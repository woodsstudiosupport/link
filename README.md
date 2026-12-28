# Woods Studio Link

**0.2 Alpha · local + cloud preview**

Link is a developer platform for microcontrollers and PC-powered hardware applications. The first reference board is the Arduino UNO R3. Native sketches remain compatible with the Arduino toolchain. Hosted applications use a connected computer; no extra components, pin knowledge, account or internet connection is required after initial setup. Virtual Mode exercises the hosted API without hardware.

## Start here

- [Windows setup and first project](docs/GETTING-STARTED.md)
- [Cloud deployment and pairing](docs/CLOUD.md)
- [Hosted SDK developer guide](docs/HOSTED-SDK.md)
- [Link Core serial protocol](docs/PROTOCOL.md)
- [Roadmap and status](docs/ROADMAP.md)
- [Contributing](CONTRIBUTING.md)

| Component | Location | Status |
|---|---|---|
| Link Studio | studio/Link.Studio | Native WinUI 3 source |
| Link Cloud | cloud / studio/Link.Cloud | Pages website & separate WinUI PC companion |
| Link Core | firmware/libraries/LinkCore | Lightweight Arduino library |
| Reference firmware | firmware/LinkReference | UNO R3 protocol sketch |
| Hosted SDK / runtime / CLI | runtime | Node.js, virtual + USB transports |
| Registry | registry | Local package catalogue |
| Examples | examples | Native Blink and Hosted Hello |

## Quick virtual test (Node.js 20+)

```powershell
node --test runtime/test/sdk.test.mjs
node runtime/src/cli.mjs info --virtual
node runtime/src/cli.mjs run examples/hosted/hello.mjs --virtual
```

No npm install is necessary for Virtual Mode.

## Windows Studio

Build using Visual Studio 2022 with the Windows App SDK / WinUI and .NET 8 desktop development components, then run the published Link.Studio.exe. See the setup guide for prerequisites and board installation. Standard native Arduino development does not require LinkReference firmware; hosted mode does.

This is a foundation preview, not a stable release. The initial [automated verification run](https://github.com/woodsstudiosupport/link/actions/runs/52279450817) passed the hosted SDK tests, compiled both Arduino sketches for the UNO R3, and published the Windows x64 Studio artifact. Download Link-Studio-win-x64 from the run artifacts while signed into GitHub. Physical USB upload, serial, and interactive Windows smoke tests remain outstanding. Link Cloud uses the existing Forma Identity Platform; the public deployment requires a dedicated Pages project, D1 binding and registered Forma client. The Link SDK remains local, not yet published to npm.

MIT license for the original Link code and documentation. Arduino CLI and other dependencies retain their separate licenses; they are installed independently.
