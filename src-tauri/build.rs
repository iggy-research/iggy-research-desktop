fn main() {
    // Build Mac App Store (feature "appstore"): StoreKit 2 i zakładki App Sandbox z biblioteki Swift
    #[cfg(feature = "appstore")]
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        swift_rs::SwiftLinker::new("12.0")
            .with_package("IggyStore", "./swift-lib/")
            .link();
    }
    tauri_build::build()
}
