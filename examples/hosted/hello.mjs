// Works on Windows with an UNO R3 (LinkReference firmware) or Virtual Mode.
// The runtime injects the selected device; no direct pin manipulation required.
export default async function main(device) {
  console.log(await device.info());
  try {
    await device.led.on();
    console.log('Built-in indicator on:', await device.led.get());
    await new Promise(resolve => setTimeout(resolve, 1200));
  } finally {
    await device.led.off();
  }
}
