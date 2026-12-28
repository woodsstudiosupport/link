# Getting started — UNO R3 + Windows

## Requirements
- Windows 11 x64 (or compatible Windows 10 x64, not verified)
- Arduino UNO R3, USB data cable
- [Arduino CLI](https://arduino.github.io/arduino-cli/latest/installation/), available on PATH as arduino-cli.exe
- [Node.js](https://nodejs.org/) version 20 or later for hosted applications
- For building Studio from source: Visual Studio 2022 with WinUI/Windows App SDK tooling, Windows SDK 10.0.19041 or later and .NET 8 SDK

Open a fresh PowerShell after installing tools. Verify with arduino-cli version and node --version. When PATH is inconvenient, set LINK_ARDUINO_CLI and LINK_NODE to the full executable paths before starting Studio.

## Configure

From the repository root run:

```powershell
.\scripts\Setup-Toolchain.ps1
```

If PowerShell blocks scripts, review the script and use a one-process invocation, not a machine-wide execution-policy change:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\Setup-Toolchain.ps1
```

This downloads the AVR core and Node serial driver. USB serial support must be installed in the same runtime directory used by Studio. The published folder includes its own Setup-Toolchain.ps1; run that copy if you use the published executable. Native Arduino development and Virtual Mode do not need the Node serial driver.

## Build Studio

Open Developer PowerShell for Visual Studio. From the repository root:

```powershell
.\scripts\Build-Studio.ps1
.\dist\Link-Studio-win-x64\Link.Studio.exe
```

For the initial prebuilt Windows artifact, open the [passing verification run](https://github.com/woodsstudiosupport/link/actions/runs/52279450817), sign in to GitHub if needed, and download Link-Studio-win-x64 under Artifacts. Extract it fully before launching and run its setup script. Do not run the EXE from inside a ZIP.

## First project: Native

1. Connect the UNO R3 using a USB data cable. Close Arduino IDE serial monitors.
2. Open Link Studio; select Refresh and choose the correct COM port. A clone may appear as an unknown USB serial device: confirm the port in Device Manager.
3. Click Native Blink. The template is copied into Documents/Link Projects so it won't overwrite examples.
4. Click Build. The Arduino CLI compiles the sketch; inspect the output, including flash and RAM usage.
5. Click Upload and confirm. This replaces the existing sketch, not the bootloader. The built-in L LED should blink.

Alternatively compile/upload directly:

```powershell
arduino-cli board list
arduino-cli compile --fqbn arduino:avr:uno examples/native/Blink
arduino-cli upload -p COM3 --fqbn arduino:avr:uno examples/native/Blink
```

Replace COM3 with your board's real port.

## First project: Hosted

1. Select Link Reference in Studio and click Upload to install the reference firmware. It replaces Native Blink. The UNO is still a regular Arduino.
2. Close the serial monitor (Studio also closes it automatically before tool operations).
3. Select Hosted Hello, switch the mode from Virtual to Hosted, select the board's COM port, and click Identify device.
4. Click Test built-in LED. The LED should pulse three times.
5. Click Run hosted. Review and approve the local code execution prompt. The hosted example lights the LED for 1.2 seconds.

CLI equivalent (from repository root):

```powershell
arduino-cli compile --fqbn arduino:avr:uno --libraries firmware/libraries firmware/LinkReference
arduino-cli upload -p COM3 --fqbn arduino:avr:uno firmware/LinkReference
node runtime/src/cli.mjs info --port COM3
node runtime/src/cli.mjs run examples/hosted/hello.mjs --port COM3
```

## First project: Virtual
Open Hosted Hello, keep the mode Virtual, then click Run hosted. The virtual LED state is simulated and no physical COM port is opened. Or use node runtime/src/cli.mjs blink --virtual.

## Troubleshooting
- App won't launch: fully extract the artifact and keep all files together. Double-click the included `Start-Link-Studio.cmd` or `Start-Link-Cloud.cmd` from the extracted folder, and retain any displayed exit code. Repair/install the official [Visual C++ x64 Redistributable](https://aka.ms/vc14/vc_redist.x64.exe) if needed. The apps include .NET and WinUI framework files.
- Local launch diagnostics: `%LOCALAPPDATA%\WoodsStudio\Link\Logs\Link.Studio-startup.log` and `Link.Cloud-startup.log`. Review before sharing; do not post credentials or project code. If no log was created, the native loader may have failed before managed startup.
- No COM port: use a known data cable, a different USB port, and Device Manager. Confirm you have a UNO R3 (not R4).
- Access denied: close other serial monitors, hosted apps and Arduino IDE; only one process can own the hardware port.
- Firmware timeout: upload LinkReference first, select the correct port, and use 115200 baud. Opening a UNO serial connection may reset the board; the runtime allows startup time.
- Build fails: install/update Arduino AVR core. Ensure your primary .ino filename matches its parent directory.
- Node cannot load serialport: rerun Setup-Toolchain.ps1 in the published directory, or npm install --include=optional in the runtime directory.
- No tools found: reopen Windows Studio after updating PATH.
- Undo Link: upload any normal Arduino sketch. There is no permanent bootloader modification.
