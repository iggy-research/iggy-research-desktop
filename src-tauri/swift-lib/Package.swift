// swift-tools-version:5.9
// StoreKit 2 i zakładki z zakresem bezpieczeństwa dla buildu Mac App Store (feature "appstore").
import PackageDescription

let package = Package(
    name: "IggyStore",
    platforms: [.macOS(.v12)],
    products: [.library(name: "IggyStore", type: .static, targets: ["IggyStore"])],
    targets: [.target(name: "IggyStore", path: "Sources/IggyStore")]
)
