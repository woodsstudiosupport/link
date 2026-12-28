# Contributing to Link

Use issues for design proposals and reproducible bugs. Please include target board, OS, firmware version, runtime version and whether the problem occurs in Virtual Mode. Do not include account tokens, serial numbers or personal logs.

Run the automated hosted SDK tests and compile the reference firmware before a pull request. Keep the UNO R3 memory budget small: fixed buffers, no required networking on the board, and no unnecessary dependencies.

Do not add live service credentials, auto-run downloaded applications, or claim support for an untested board. Use the capability protocol rather than assuming a particular pin mapping. Document breaking changes in the protocol and SDK.

The initial monorepo keeps Studio, firmware, SDK, examples and documentation changes atomic.
