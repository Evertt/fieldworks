//! Where the session's cookies stay between runs: on iOS in the Keychain, elsewhere in a file of the
//! app's own folder.

use std::{fs, io, path::PathBuf};

pub struct Vault {
    folder: PathBuf,
    /// The app's identifier, which names its session in the Keychain: each brand's app has its own.
    #[cfg(target_os = "ios")]
    service: String,
}

impl Vault {
    pub fn new(folder: PathBuf, identifier: &str) -> io::Result<Self> {
        fs::create_dir_all(&folder)?;
        #[cfg(not(target_os = "ios"))]
        let _ = identifier;
        Ok(Self {
            folder,
            #[cfg(target_os = "ios")]
            service: identifier.to_owned(),
        })
    }

    fn file(&self) -> PathBuf {
        self.folder.join("cookies.json")
    }
}

#[cfg(not(target_os = "ios"))]
impl Vault {
    /// What was saved last, if anything was; an error if that can't be told now.
    pub fn load(&self) -> io::Result<Option<Vec<u8>>> {
        match fs::read(self.file()) {
            Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
            content => content.map(Some),
        }
    }

    /// Written beside the file, then put in its place, so a crash never leaves half of it.
    pub fn save(&self, content: &[u8]) -> io::Result<()> {
        let draft = self.file().with_extension("tmp");
        fs::write(&draft, content)?;
        fs::rename(draft, self.file())
    }
}

#[cfg(target_os = "ios")]
mod keychain {
    use super::*;
    use security_framework::{
        access_control::{ProtectionMode, SecAccessControl},
        passwords::{delete_generic_password, generic_password, set_generic_password_options},
        passwords_options::PasswordOptions,
    };

    const ACCOUNT: &str = "session";

    /// `errSecItemNotFound`.
    const NOT_FOUND: i32 = -25300;

    impl Vault {
        /// Nothing on the first run after installing: the Keychain may still have the session of an
        /// app that was deleted, and whoever deletes an app expects to be signed out of it.
        pub fn load(&self) -> io::Result<Option<Vec<u8>>> {
            // Where an earlier version of the app kept the session.
            let _ = fs::remove_file(self.file());
            let installed = self.folder.join("installed");
            if !installed.exists() {
                match delete_generic_password(&self.service, ACCOUNT) {
                    Err(error) if error.code() != NOT_FOUND => {
                        eprintln!("An earlier session couldn't be removed: {error}");
                    }
                    _ => {
                        let _ = fs::write(installed, "");
                    }
                }
                return Ok(None);
            }
            match generic_password(PasswordOptions::new_generic_password(
                &self.service,
                ACCOUNT,
            )) {
                Ok(content) => Ok(Some(content)),
                Err(error) if error.code() == NOT_FOUND => Ok(None),
                Err(error) => Err(io::Error::other(error)),
            }
        }

        /// Readable once the phone was unlocked after it started, and never on another device, also
        /// not from a backup.
        pub fn save(&self, content: &[u8]) -> io::Result<()> {
            let access = SecAccessControl::create_with_protection(
                Some(ProtectionMode::AccessibleAfterFirstUnlockThisDeviceOnly),
                0,
            )
            .map_err(io::Error::other)?;
            let mut options = PasswordOptions::new_generic_password(&self.service, ACCOUNT);
            options.set_access_control(access);
            set_generic_password_options(content, options).map_err(io::Error::other)
        }
    }
}
