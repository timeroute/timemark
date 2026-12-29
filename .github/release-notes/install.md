## Installation / 安装

| System | Requires | File |
| --- | --- | --- |
| macOS | macOS 14+ | `macos-arm64.dmg` (Apple silicon), `macos-x86_64.dmg` (Intel) |
| Windows | Windows 10 1809+ | `-setup.exe` installer, or `.zip` portable |
| Linux | glibc 2.39+ and GTK 4.14+ (Ubuntu 24.04, Debian 13, Fedora 40 or newer) | `.deb`, `.rpm` or `.tar.gz` |

These builds carry no developer certificate.

- **macOS:** drag Timemark to Applications. If macOS blocks it, go to **System Settings › Privacy & Security** and choose **Open Anyway**, or run `xattr -dr com.apple.quarantine /Applications/Timemark.app`.
  将应用拖入“应用程序”。若系统阻止打开，请到“系统设置 › 隐私与安全性”点击“仍要打开”，或运行上面的命令。
- **Windows:** if SmartScreen warns, choose **More info › Run anyway**.
  若出现 SmartScreen 提示，点击“更多信息 › 仍要运行”。
- **Linux:** `sudo apt install ./<file>.deb` or `sudo dnf install ./<file>.rpm`. The archive needs the system's GTK 4 libraries.
  压缩包需要系统已安装 GTK 4 运行库。
