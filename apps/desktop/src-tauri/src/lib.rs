use design_ex_native_services::{
    atomic_write, read_limited, validate_document_header, validate_image_header,
    validate_interchange_header, validate_png_header, GrantedDocuments, RecoveryStore,
    MAX_DOCUMENT_BYTES, MAX_EXPORT_BYTES, MAX_IMAGE_BYTES,
};
use serde::Serialize;
use std::{
    path::PathBuf,
    sync::{Arc, Mutex},
};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;

#[derive(Default, Clone)]
struct NativeState {
    documents: Arc<Mutex<GrantedDocuments>>,
    recovery_lock: Arc<Mutex<()>>,
}

#[derive(Serialize)]
struct OpenedFile {
    path: String,
    name: String,
    bytes: Vec<u8>,
}

fn suggested_file_name(value: Option<String>, fallback: &str) -> String {
    value
        .as_deref()
        .and_then(|name| std::path::Path::new(name).file_name())
        .map(|name| name.to_string_lossy().into_owned())
        .filter(|name| !name.is_empty())
        .map(|name| {
            name.chars()
                .map(|c| if c.is_control() || c == '\\' { '_' } else { c })
                .take(200)
                .collect()
        })
        .unwrap_or_else(|| fallback.to_string())
}

fn fit_initial_window(app: &AppHandle) -> tauri::Result<()> {
    let Some(window) = app.get_webview_window("main") else {
        return Ok(());
    };
    let monitor = match window.current_monitor()? {
        Some(monitor) => Some(monitor),
        None => window.primary_monitor()?,
    };
    let Some(monitor) = monitor else {
        return Ok(());
    };
    let area = monitor.work_area();
    let scale = monitor.scale_factor();
    if area.size.width == 0 || area.size.height == 0 || !scale.is_finite() || scale <= 0.0 {
        return Ok(());
    }

    // Monitor coordinates are physical pixels; the configured minimum is logical.
    // Reserve any OS frame inset even though the workbench is undecorated.
    let outer = window.outer_size()?;
    let inner = window.inner_size()?;
    let frame_width = outer.width.saturating_sub(inner.width);
    let frame_height = outer.height.saturating_sub(inner.height);
    let available_width = area.size.width.saturating_sub(frame_width).max(1);
    let available_height = area.size.height.saturating_sub(frame_height).max(1);
    window.set_min_size(Some(tauri::PhysicalSize::new(
        ((980.0 * scale).floor() as u32).min(available_width),
        ((640.0 * scale).floor() as u32).min(available_height),
    )))?;

    if outer.width > area.size.width || outer.height > area.size.height {
        let width = inner.width.min(available_width);
        let height = inner.height.min(available_height);
        window.set_size(tauri::PhysicalSize::new(width, height))?;
        window.set_position(tauri::PhysicalPosition::new(
            area.position.x + (area.size.width.saturating_sub(width + frame_width) / 2) as i32,
            area.position.y + (area.size.height.saturating_sub(height + frame_height) / 2) as i32,
        ))?;
    }
    // This runs once. No maximum size or resize listener constrains later use.
    Ok(())
}

const REQUEST_QUIT: &str = "design-ex-request-quit";

fn request_main_window_close(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
        if let Err(error) = window.close() {
            eprintln!("Could not request workbench close: {error}");
        }
    } else {
        app.exit(0);
    }
}

#[cfg(target_os = "macos")]
fn guarded_macos_menu(app: &AppHandle) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    use tauri::menu::{Menu, MenuItem};

    let menu = Menu::default(app)?;
    let items = menu.items()?;
    // In the pinned Tauri default menu, the application submenu is first and
    // its final item is the predefined Quit action. That action calls Cocoa's
    // terminate: directly, bypassing a cancellable Tauri exit request.
    let app_menu = items
        .first()
        .and_then(|item| item.as_submenu())
        .ok_or_else(|| std::io::Error::other("Missing default application menu"))?;
    let entries = app_menu.items()?;
    let quit = entries
        .last()
        .and_then(|item| item.as_predefined_menuitem())
        .ok_or_else(|| std::io::Error::other("Missing default Quit menu item"))?;
    let guarded_quit =
        MenuItem::with_id(app, REQUEST_QUIT, quit.text()?, true, Some("CmdOrCtrl+Q"))?;
    app_menu.remove_at(entries.len() - 1)?;
    app_menu.append(&guarded_quit)?;
    Ok(menu)
}

fn recovery_store(app: &AppHandle) -> Result<RecoveryStore, String> {
    app.path()
        .app_local_data_dir()
        .map(|directory| RecoveryStore::new(directory.join("recovery")))
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn native_open_document(
    app: AppHandle,
    state: State<'_, NativeState>,
) -> Result<Option<OpenedFile>, String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let Some(file) = app
            .dialog()
            .file()
            .add_filter("Design EX", &["exdesign"])
            .blocking_pick_file()
        else {
            return Ok(None);
        };
        let path = file
            .into_path()
            .map_err(|e| e.to_string())?
            .canonicalize()
            .map_err(|e| e.to_string())?;
        let bytes = read_limited(&path, MAX_DOCUMENT_BYTES).map_err(|e| e.to_string())?;
        validate_document_header(&bytes).map_err(|e| e.to_string())?;
        let path = state
            .documents
            .lock()
            .map_err(|_| "STATE_LOCK_FAILED")?
            .grant_opened(&path, &bytes)
            .map_err(|e| e.to_string())?;
        let name = path
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned();
        Ok(Some(OpenedFile {
            path: path.to_string_lossy().into_owned(),
            name,
            bytes,
        }))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn native_save_document(
    app: AppHandle,
    state: State<'_, NativeState>,
    path: Option<String>,
    bytes: Vec<u8>,
    suggested_name: Option<String>,
) -> Result<Option<String>, String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        validate_document_header(&bytes).map_err(|e| e.to_string())?;
        if let Some(path) = path {
            let path = PathBuf::from(path);
            let mut documents = state.documents.lock().map_err(|_| "STATE_LOCK_FAILED")?;
            if documents.has(&path) {
                let saved = documents
                    .save_granted(&path, &bytes)
                    .map_err(|e| e.to_string())?;
                return Ok(Some(saved.to_string_lossy().into_owned()));
            }
            // A remembered/ungranted path never silently gains write permission.
        }
        let Some(file) = app
            .dialog()
            .file()
            .add_filter("Design EX", &["exdesign"])
            .set_file_name(suggested_file_name(suggested_name, "Untitled.exdesign"))
            .blocking_save_file()
        else {
            return Ok(None);
        };
        let path = file.into_path().map_err(|e| e.to_string())?;
        let saved = state
            .documents
            .lock()
            .map_err(|_| "STATE_LOCK_FAILED")?
            .save_dialog_choice(&path, &bytes)
            .map_err(|e| e.to_string())?;
        Ok(Some(saved.to_string_lossy().into_owned()))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn native_import_image(app: AppHandle) -> Result<Option<OpenedFile>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let Some(file) = app
            .dialog()
            .file()
            .add_filter("PNG / JPEG", &["png", "jpg", "jpeg"])
            .blocking_pick_file()
        else {
            return Ok(None);
        };
        let path = file.into_path().map_err(|e| e.to_string())?;
        let bytes = read_limited(&path, MAX_IMAGE_BYTES).map_err(|e| e.to_string())?;
        validate_image_header(&bytes).map_err(|e| e.to_string())?;
        let name = path
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned();
        Ok(Some(OpenedFile {
            path: path.to_string_lossy().into_owned(),
            name,
            bytes,
        }))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn native_export_png(
    app: AppHandle,
    bytes: Vec<u8>,
    suggested_name: Option<String>,
) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        validate_png_header(&bytes).map_err(|e| e.to_string())?;
        let Some(file) = app
            .dialog()
            .file()
            .add_filter("PNG", &["png"])
            .set_file_name(suggested_file_name(suggested_name, "Design.png"))
            .blocking_save_file()
        else {
            return Ok(None);
        };
        let path = file.into_path().map_err(|e| e.to_string())?;
        atomic_write(&path, &bytes, MAX_EXPORT_BYTES).map_err(|e| e.to_string())?;
        Ok(Some(path.to_string_lossy().into_owned()))
    })
    .await
    .map_err(|e| e.to_string())?
}

fn interchange_filter(format: &str) -> Result<(&'static str, &'static str), String> {
    match format {
        "psd" => Ok(("Photoshop PSD", "psd")),
        "ora" => Ok(("OpenRaster", "ora")),
        "pdf" => Ok(("PDF", "pdf")),
        _ => Err("UNSUPPORTED_INTERCHANGE_FORMAT".into()),
    }
}

#[tauri::command]
async fn native_import_interchange(app: AppHandle) -> Result<Option<OpenedFile>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let Some(file) = app
            .dialog()
            .file()
            .add_filter("PSD / OpenRaster / PDF", &["psd", "ora", "pdf"])
            .blocking_pick_file()
        else {
            return Ok(None);
        };
        let path = file.into_path().map_err(|e| e.to_string())?;
        let format = path
            .extension()
            .and_then(|extension| extension.to_str())
            .unwrap_or_default()
            .to_ascii_lowercase();
        interchange_filter(&format)?;
        let bytes = read_limited(&path, MAX_DOCUMENT_BYTES).map_err(|e| e.to_string())?;
        validate_interchange_header(&bytes, &format).map_err(|e| e.to_string())?;
        let name = path
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned();
        // Imported sources do not grant direct writes or become the EXDESIGN save path.
        Ok(Some(OpenedFile {
            path: path.to_string_lossy().into_owned(),
            name,
            bytes,
        }))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn native_export_interchange(
    app: AppHandle,
    bytes: Vec<u8>,
    format: String,
    suggested_name: Option<String>,
) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (label, extension) = interchange_filter(&format)?;
        validate_interchange_header(&bytes, &format).map_err(|e| e.to_string())?;
        let fallback = format!("Design.{extension}");
        let Some(file) = app
            .dialog()
            .file()
            .add_filter(label, &[extension])
            .set_file_name(suggested_file_name(suggested_name, &fallback))
            .blocking_save_file()
        else {
            return Ok(None);
        };
        let path = file.into_path().map_err(|e| e.to_string())?;
        atomic_write(&path, &bytes, MAX_DOCUMENT_BYTES).map_err(|e| e.to_string())?;
        Ok(Some(path.to_string_lossy().into_owned()))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn native_export_game_bundle(
    app: AppHandle,
    bytes: Vec<u8>,
    suggested_name: Option<String>,
) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        validate_document_header(&bytes).map_err(|e| e.to_string())?;
        let Some(file) = app
            .dialog()
            .file()
            .add_filter("Game asset ZIP", &["zip"])
            .set_file_name(suggested_file_name(
                suggested_name,
                "design-game-assets.zip",
            ))
            .blocking_save_file()
        else {
            return Ok(None);
        };
        let path = file.into_path().map_err(|e| e.to_string())?;
        atomic_write(&path, &bytes, MAX_EXPORT_BYTES).map_err(|e| e.to_string())?;
        Ok(Some(path.to_string_lossy().into_owned()))
    })
    .await
    .map_err(|e| e.to_string())?
}

const MAX_SVG_BYTES: usize = 16 * 1024 * 1024;

#[tauri::command]
async fn native_import_svg(app: AppHandle) -> Result<Option<OpenedFile>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let Some(file) = app
            .dialog()
            .file()
            .add_filter("SVG", &["svg"])
            .blocking_pick_file()
        else {
            return Ok(None);
        };
        let path = file.into_path().map_err(|e| e.to_string())?;
        let bytes = read_limited(&path, MAX_SVG_BYTES).map_err(|e| e.to_string())?;
        std::str::from_utf8(&bytes).map_err(|_| "INVALID_SVG_UTF8")?;
        let name = path
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned();
        Ok(Some(OpenedFile {
            path: path.to_string_lossy().into_owned(),
            name,
            bytes,
        }))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn native_export_svg(
    app: AppHandle,
    bytes: Vec<u8>,
    suggested_name: Option<String>,
) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if bytes.len() > MAX_SVG_BYTES {
            return Err("SVG_TOO_LARGE".into());
        }
        let svg = std::str::from_utf8(&bytes).map_err(|_| "INVALID_SVG_UTF8")?;
        if !svg.starts_with("<svg xmlns=\"http://www.w3.org/2000/svg\"") || !svg.ends_with("</svg>")
        {
            return Err("INVALID_SVG_HEADER".into());
        }
        let Some(file) = app
            .dialog()
            .file()
            .add_filter("SVG", &["svg"])
            .set_file_name(suggested_file_name(suggested_name, "Design.svg"))
            .blocking_save_file()
        else {
            return Ok(None);
        };
        let path = file.into_path().map_err(|e| e.to_string())?;
        atomic_write(&path, &bytes, MAX_SVG_BYTES).map_err(|e| e.to_string())?;
        Ok(Some(path.to_string_lossy().into_owned()))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn recovery_save(
    app: AppHandle,
    state: State<'_, NativeState>,
    bytes: Vec<u8>,
) -> Result<(), String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = state
            .recovery_lock
            .lock()
            .map_err(|_| "STATE_LOCK_FAILED")?;
        recovery_store(&app)?
            .save(&bytes)
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn recovery_load(
    app: AppHandle,
    state: State<'_, NativeState>,
) -> Result<Option<Vec<u8>>, String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = state
            .recovery_lock
            .lock()
            .map_err(|_| "STATE_LOCK_FAILED")?;
        recovery_store(&app)?.load().map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn recovery_clear(app: AppHandle, state: State<'_, NativeState>) -> Result<(), String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = state
            .recovery_lock
            .lock()
            .map_err(|_| "STATE_LOCK_FAILED")?;
        recovery_store(&app)?.clear().map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            // M0 has one active document/recovery slot. A second launch focuses
            // this workbench rather than allowing concurrent recovery writers.
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .manage(NativeState::default())
        .on_menu_event(|app, event| {
            if event.id().as_ref() == REQUEST_QUIT {
                request_main_window_close(app);
            }
        })
        .setup(|app| {
            if let Err(error) = fit_initial_window(app.handle()) {
                eprintln!("Could not fit the initial window to the display: {error}");
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            native_open_document,
            native_save_document,
            native_import_image,
            native_export_png,
            native_import_svg,
            native_export_svg,
            native_import_interchange,
            native_export_interchange,
            native_export_game_bundle,
            recovery_save,
            recovery_load,
            recovery_clear,
        ]);
    #[cfg(target_os = "macos")]
    let builder = builder.menu(guarded_macos_menu);

    builder
        .build(tauri::generate_context!())
        .expect("Design EX desktop failed to start")
        .run(|app, event| {
            if let tauri::RunEvent::ExitRequested { api, .. } = event {
                if app.get_webview_window("main").is_some() {
                    api.prevent_exit();
                    // close() queues a CloseRequested event; the existing JS
                    // Save/Discard/Cancel handler remains the only authority.
                    // Destroyed removes the window before final-window exit,
                    // so that subsequent exit is allowed without recursion.
                    request_main_window_close(app);
                }
            }
        });
}
