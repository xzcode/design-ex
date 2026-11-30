//! Bounded native I/O. This crate never owns or interprets the editable document.
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    fs::{self, File},
    io::{self, Read, Write},
    path::{Path, PathBuf},
};
use tempfile::NamedTempFile;
use thiserror::Error;

pub const MAX_DOCUMENT_BYTES: usize = 256 * 1024 * 1024;
pub const MAX_IMAGE_BYTES: usize = 64 * 1024 * 1024;
pub const MAX_EXPORT_BYTES: usize = 256 * 1024 * 1024;

#[derive(Debug, Error)]
pub enum PersistenceError {
    #[error("FILE_IO: {0}")]
    Io(#[from] io::Error),
    #[error("FILE_TOO_LARGE: the file exceeds the {0} byte safety limit")]
    TooLarge(usize),
    #[error("INVALID_FILE: {0}")]
    Invalid(&'static str),
    #[error("PATH_NOT_GRANTED: select the document through the file dialog")]
    NotGranted,
    #[error("FILE_CHANGED_EXTERNALLY: use Save As to preserve both versions")]
    Conflict,
}
pub type Result<T> = std::result::Result<T, PersistenceError>;

/// Bound both preflight allocation and the actual read if the file grows concurrently.
pub fn read_limited(path: &Path, limit: usize) -> Result<Vec<u8>> {
    let file = File::open(path)?;
    let metadata = file.metadata()?;
    if !metadata.is_file() {
        return Err(PersistenceError::Invalid("not a regular file"));
    }
    if metadata.len() > limit as u64 {
        return Err(PersistenceError::TooLarge(limit));
    }
    let mut bytes = Vec::with_capacity(metadata.len() as usize);
    file.take(limit as u64 + 1).read_to_end(&mut bytes)?;
    check_size(&bytes, limit)?;
    Ok(bytes)
}

pub fn check_size(bytes: &[u8], limit: usize) -> Result<()> {
    if bytes.len() > limit {
        Err(PersistenceError::TooLarge(limit))
    } else {
        Ok(())
    }
}

pub fn validate_document_header(bytes: &[u8]) -> Result<()> {
    check_size(bytes, MAX_DOCUMENT_BYTES)?;
    if !bytes.starts_with(b"PK\x03\x04") {
        return Err(PersistenceError::Invalid(
            "expected an EXDESIGN ZIP container",
        ));
    }
    Ok(())
}

pub fn validate_png_header(bytes: &[u8]) -> Result<()> {
    check_size(bytes, MAX_EXPORT_BYTES)?;
    if !bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Err(PersistenceError::Invalid("expected PNG bytes"));
    }
    Ok(())
}

pub fn validate_image_header(bytes: &[u8]) -> Result<()> {
    check_size(bytes, MAX_IMAGE_BYTES)?;
    if !bytes.starts_with(b"\x89PNG\r\n\x1a\n") && !bytes.starts_with(b"\xff\xd8\xff") {
        return Err(PersistenceError::Invalid("expected PNG or JPEG bytes"));
    }
    Ok(())
}

/// Cheap native format gate before IPC or a save dialog. Portable codecs still
/// validate the complete container and resources before replacing editor state.
pub fn validate_interchange_header(bytes: &[u8], format: &str) -> Result<()> {
    check_size(bytes, MAX_DOCUMENT_BYTES)?;
    match format {
        "psd" => {
            if bytes.len() < 26 || !bytes.starts_with(b"8BPS\0\x01") {
                return Err(PersistenceError::Invalid("expected a PSD version 1 header"));
            }
            if bytes[6..12].iter().any(|byte| *byte != 0) {
                return Err(PersistenceError::Invalid("invalid PSD reserved header"));
            }
            let channels = u16::from_be_bytes([bytes[12], bytes[13]]);
            let height = u32::from_be_bytes([bytes[14], bytes[15], bytes[16], bytes[17]]);
            let width = u32::from_be_bytes([bytes[18], bytes[19], bytes[20], bytes[21]]);
            let depth = u16::from_be_bytes([bytes[22], bytes[23]]);
            if !(1..=56).contains(&channels)
                || width == 0
                || height == 0
                || width > 16384
                || height > 16384
                || u64::from(width) * u64::from(height) > 64 * 1024 * 1024
                || !matches!(depth, 1 | 8 | 16 | 32)
            {
                return Err(PersistenceError::Invalid(
                    "invalid or oversized PSD dimensions",
                ));
            }
        }
        "ora" => {
            if bytes.len() < 30 || !bytes.starts_with(b"PK\x03\x04") {
                return Err(PersistenceError::Invalid(
                    "expected an OpenRaster ZIP header",
                ));
            }
        }
        "pdf" => {
            // Match the portable PDF.js probe: tolerate a short producer preamble
            // or UTF-8 BOM, while keeping the scan bounded to the first 1024 bytes.
            let header = bytes[..bytes.len().min(1024)]
                .windows(5)
                .position(|window| window == b"%PDF-")
                .and_then(|offset| bytes.get(offset..offset + 9));
            if !header.is_some_and(|header| {
                header[5].is_ascii_digit()
                    && header[6] == b'.'
                    && header[7].is_ascii_digit()
                    && header[8].is_ascii_whitespace()
            }) {
                return Err(PersistenceError::Invalid("expected a PDF version header"));
            }
        }
        _ => return Err(PersistenceError::Invalid("unsupported interchange format")),
    }
    Ok(())
}

/// Normalize an authorized destination without following the last component.
/// Parent directory must exist; replacing a symlink/directory is rejected.
pub fn normalized_target(path: &Path) -> Result<PathBuf> {
    let filename = path
        .file_name()
        .ok_or(PersistenceError::Invalid("missing filename"))?;
    let parent = path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or(Path::new("."));
    let target = parent.canonicalize()?.join(filename);
    match fs::symlink_metadata(&target) {
        Ok(m) if !m.file_type().is_file() => {
            return Err(PersistenceError::Invalid(
                "destination is not a regular file",
            ));
        }
        Ok(_) => {}
        Err(e) if e.kind() == io::ErrorKind::NotFound => {}
        Err(e) => return Err(e.into()),
    }
    Ok(target)
}

/// Write a sibling temporary file, sync it, then replace the destination in one rename.
/// A failed write or replacement does not truncate/delete the existing destination.
/// tempfile handles platform-specific replacement (including Windows).
pub fn atomic_write(path: &Path, bytes: &[u8], limit: usize) -> Result<()> {
    check_size(bytes, limit)?;
    let target = normalized_target(path)?;
    let parent = target
        .parent()
        .ok_or(PersistenceError::Invalid("missing parent"))?;
    let old_permissions = fs::metadata(&target).ok().map(|m| m.permissions());
    let mut temporary = NamedTempFile::new_in(parent)?;
    temporary.write_all(bytes)?;
    if let Some(permissions) = old_permissions {
        temporary.as_file().set_permissions(permissions)?;
    }
    temporary.as_file().sync_all()?;
    temporary
        .persist(&target)
        .map_err(|e| PersistenceError::Io(e.error))?;
    // Unix directory fsync makes the rename durable on filesystems supporting it.
    // Windows persistence/AV locking still needs validation on a Windows runner.
    #[cfg(unix)]
    File::open(parent)?.sync_all()?;
    Ok(())
}

fn fingerprint(bytes: &[u8]) -> [u8; 32] {
    Sha256::digest(bytes).into()
}

/// Exact-path session grants; no recursive filesystem permission is exposed to JS.
#[derive(Default)]
pub struct GrantedDocuments {
    files: HashMap<PathBuf, [u8; 32]>,
}
impl GrantedDocuments {
    pub fn grant_opened(&mut self, path: &Path, bytes: &[u8]) -> Result<PathBuf> {
        let target = normalized_target(path)?;
        self.files.insert(target.clone(), fingerprint(bytes));
        Ok(target)
    }

    pub fn has(&self, path: &Path) -> bool {
        normalized_target(path)
            .ok()
            .is_some_and(|p| self.files.contains_key(&p))
    }

    pub fn save_granted(&mut self, path: &Path, bytes: &[u8]) -> Result<PathBuf> {
        validate_document_header(bytes)?;
        let target = normalized_target(path)?;
        let previous = self
            .files
            .get(&target)
            .ok_or(PersistenceError::NotGranted)?;
        let current = read_limited(&target, MAX_DOCUMENT_BYTES).map_err(|e| match e {
            PersistenceError::Io(ref io) if io.kind() == io::ErrorKind::NotFound => {
                PersistenceError::Conflict
            }
            other => other,
        })?;
        if &fingerprint(&current) != previous {
            return Err(PersistenceError::Conflict);
        }
        atomic_write(&target, bytes, MAX_DOCUMENT_BYTES)?;
        self.files.insert(target.clone(), fingerprint(bytes));
        Ok(target)
    }

    /// Call only for the exact path returned by a completed native Save dialog.
    pub fn save_dialog_choice(&mut self, path: &Path, bytes: &[u8]) -> Result<PathBuf> {
        validate_document_header(bytes)?;
        let target = normalized_target(path)?;
        atomic_write(&target, bytes, MAX_DOCUMENT_BYTES)?;
        self.files.insert(target.clone(), fingerprint(bytes));
        Ok(target)
    }
}

pub struct RecoveryStore {
    directory: PathBuf,
}
impl RecoveryStore {
    pub fn new(directory: impl Into<PathBuf>) -> Self {
        Self {
            directory: directory.into(),
        }
    }
    pub fn path(&self) -> PathBuf {
        self.directory.join("recovery.exdesign")
    }
    pub fn save(&self, bytes: &[u8]) -> Result<()> {
        validate_document_header(bytes)?;
        fs::create_dir_all(&self.directory)?;
        atomic_write(&self.path(), bytes, MAX_DOCUMENT_BYTES)
    }
    pub fn load(&self) -> Result<Option<Vec<u8>>> {
        match read_limited(&self.path(), MAX_DOCUMENT_BYTES) {
            Ok(bytes) => {
                validate_document_header(&bytes)?;
                Ok(Some(bytes))
            }
            Err(PersistenceError::Io(ref e)) if e.kind() == io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(e),
        }
    }
    pub fn clear(&self) -> Result<()> {
        match fs::remove_file(self.path()) {
            Ok(()) => {
                #[cfg(unix)]
                File::open(&self.directory)?.sync_all()?;
                Ok(())
            }
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(()),
            Err(e) => Err(e.into()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const V1: &[u8] = b"PK\x03\x04first snapshot";
    const V2: &[u8] = b"PK\x03\x04second snapshot";

    #[test]
    fn replacement_is_complete_and_failed_preflight_preserves_existing() {
        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join("document.exdesign");
        atomic_write(&target, V1, 100).unwrap();
        atomic_write(&target, V2, 100).unwrap();
        assert_eq!(fs::read(&target).unwrap(), V2);
        assert!(atomic_write(&target, V1, 2).is_err());
        assert_eq!(fs::read(&target).unwrap(), V2);
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }

    #[test]
    fn unauthorized_and_externally_changed_paths_are_not_overwritten() {
        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join("document.exdesign");
        fs::write(&target, V1).unwrap();
        let mut grants = GrantedDocuments::default();
        assert!(matches!(
            grants.save_granted(&target, V2),
            Err(PersistenceError::NotGranted)
        ));
        grants.grant_opened(&target, V1).unwrap();
        fs::write(&target, b"external edit").unwrap();
        assert!(matches!(
            grants.save_granted(&target, V2),
            Err(PersistenceError::Conflict)
        ));
        assert_eq!(fs::read(&target).unwrap(), b"external edit");
        grants.save_dialog_choice(&target, V2).unwrap();
        grants.save_granted(&target, V1).unwrap();
        assert_eq!(fs::read(&target).unwrap(), V1);
    }

    #[test]
    fn recovery_survives_reopening_and_invalid_save_preserves_previous() {
        let dir = tempfile::tempdir().unwrap();
        let store = RecoveryStore::new(dir.path().join("app"));
        assert_eq!(store.load().unwrap(), None);
        store.save(V1).unwrap();
        assert!(store.save(b"not a document").is_err());
        let reopened = RecoveryStore::new(dir.path().join("app"));
        assert_eq!(reopened.load().unwrap().as_deref(), Some(V1));
        reopened.clear().unwrap();
        reopened.clear().unwrap();
        assert_eq!(reopened.load().unwrap(), None);
    }

    #[test]
    fn bounded_reads_and_file_kinds_reject_invalid_input() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("large");
        fs::write(&file, [0; 32]).unwrap();
        assert!(matches!(
            read_limited(&file, 16),
            Err(PersistenceError::TooLarge(16))
        ));
        assert!(read_limited(dir.path(), 100).is_err());
        assert!(validate_png_header(V1).is_err());
        assert!(validate_image_header(b"<svg/>").is_err());
    }

    #[test]
    fn interchange_headers_reject_mislabeled_truncated_and_oversized_inputs() {
        let mut psd = [0_u8; 26];
        psd[..6].copy_from_slice(b"8BPS\0\x01");
        psd[13] = 4;
        psd[17] = 2;
        psd[21] = 2;
        psd[23] = 8;
        psd[25] = 3;
        assert!(validate_interchange_header(&psd, "psd").is_ok());
        for length in 0..26 {
            assert!(validate_interchange_header(&psd[..length], "psd").is_err());
        }
        psd[5] = 2;
        assert!(validate_interchange_header(&psd, "psd").is_err());
        psd[5] = 1;
        psd[18..22].copy_from_slice(&16385_u32.to_be_bytes());
        assert!(validate_interchange_header(&psd, "psd").is_err());
        assert!(validate_interchange_header(b"%PDF-1.7\n", "pdf").is_ok());
        assert!(validate_interchange_header(b"%PDF-2.0\r\n", "pdf").is_ok());
        assert!(
            validate_interchange_header(b"\xef\xbb\xbfproducer preamble\n%PDF-1.7\n", "pdf")
                .is_ok()
        );
        let mut late_pdf = vec![b' '; 1024];
        late_pdf.extend_from_slice(b"%PDF-1.7\n");
        assert!(validate_interchange_header(&late_pdf, "pdf").is_err());
        assert!(validate_interchange_header(b"%PDF-1.7script", "pdf").is_err());
        assert!(validate_interchange_header(b"%PDF-1.7\n", "psd").is_err());
        assert!(validate_interchange_header(b"%PDF-1.7\n", "unknown").is_err());
        let mut ora = [0_u8; 30];
        ora[..4].copy_from_slice(b"PK\x03\x04");
        assert!(validate_interchange_header(&ora, "ora").is_ok());
        assert!(validate_interchange_header(&ora[..4], "ora").is_err());
        assert!(validate_interchange_header(&ora, "pdf").is_err());
    }

    #[cfg(unix)]
    #[test]
    fn symlink_destination_never_replaces_another_file() {
        use std::os::unix::fs::symlink;
        let dir = tempfile::tempdir().unwrap();
        let real = dir.path().join("real");
        let link = dir.path().join("link");
        fs::write(&real, V1).unwrap();
        symlink(&real, &link).unwrap();
        assert!(atomic_write(&link, V2, 100).is_err());
        assert_eq!(fs::read(&real).unwrap(), V1);
    }
}
