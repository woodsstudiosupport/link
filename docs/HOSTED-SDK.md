# Hosted SDK

A hosted project is a local JavaScript module exporting a default async function. Link Runtime provides the connected device and closes the connection when the function exits. The PC performs networking, processing, storage and any other application logic. Only the LED commands execute on the UNO R3.

```js
export default async function main(device) {
  console.log(await device.info());
  await device.led.on();
  console.log(await device.led.get());
  await device.led.off();
}
```

Run from the repository:
```powershell
node runtime/src/cli.mjs run path/to/my-app.mjs --virtual
node runtime/src/cli.mjs run path/to/my-app.mjs --port COM3
```

| API | Result |
|---|---|
| device.info() | board, firmware version, capabilities |
| device.ping() | PONG |
| device.led.on() | acknowledgement ("1") |
| device.led.off() | acknowledgement ("0") |
| device.led.get() | boolean |
| device.led.set(boolean) | acknowledgement |
| device.close() | close connection |

For standalone scripts import connect from the relative path to runtime/src/index.mjs and call connect({port:'COM3'}) or connect({virtual:true}). Use try/finally to close the device. The SDK is private in package.json until official package publication.

Hosted programs run with the current user's OS permissions, not inside a sandbox. Run only trusted code. Do not run unknown scripts from a registry automatically. No Forma authentication or remote upload is implemented yet.
