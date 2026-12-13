# Windows reader integration

Candidate device [SecuGen Hamster Pro 20](https://secugen.com/products/hamster-pro-20/). Confirm exact model and offline template access with the seller. Do not assume an Aadhaar RD-only unit will work. Obtain [drivers](https://secugen.com/drivers/) and [FDx SDK Pro for Windows](https://secugen.com/request-free-software/) from SecuGen. Confirm x64 support and redistribution rights. No SDK, driver or device was available for this build.

The proposed C++ adapter is uncompiled. Verify the installed header, HSGFPM handle, device constants, function signatures, import library and SG400 length against the supplied samples. Example from an x64 Visual Studio developer prompt after setting SDK to the local SDK path, adjusting vendor paths and library name as necessary:

    cl /std:c++17 /EHsc /O2 /I"%SDK%\include" native\reader.cpp /Fe:native\runtime\reader.exe /link /LIBPATH:"%SDK%\lib\x64" sgfplib.lib

Place permitted signed runtime DLLs alongside the helper or install the approved vendor runtime. Sign the helper and protect its directory from modification. Run npm run dist locally with this folder populated. Inspect resources/scanner in the installed app. Do not upload vendor material without authorization.

The main process starts reader.exe in probe, register or identify mode. Standard input contains consecutive decrypted 400-byte SG400 templates. Standard output is empty for probe, a single template for successful registration, or a little-endian 32-bit gallery index for identification. An out-of-range index means no match. The helper compares the probe locally against each template and rejects ambiguous matches. No separate search service is used. Capture buffers are memory-only. Timeout, disconnect and missing bridge must not insert records. Linear matching is intended for small rosters. Validate enrollment repeatability and matching thresholds before use.

On a restricted test station verify driver recognition, unplug and reconnect, low quality, unknown finger, duplicate enrollment, wrong finger, rapid repeat, midnight rollover, template deletion, reboot and offline behavior. Check identification latency at capacity. Never transfer biometric data to cloud development or CI.
