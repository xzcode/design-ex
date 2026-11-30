use design_ex_native_services::{
    atomic_write, read_limited, validate_document_header, validate_image_header,
    validate_png_header, GrantedDocuments, RecoveryStore, MAX_DOCUMENT_BYTES, MAX_EXPORT_BYTES,
    MAX_IMAGE_BYTES,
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
    tauri::Builder::default()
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
        .manage(NativeState::default())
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
            recovery_save,
            recovery_load,
            recovery_clear,
        ])
        .run(tauri::generate_context!())
        .expect("Design EX desktop failed to start");
}
