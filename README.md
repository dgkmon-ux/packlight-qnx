# Packlight

A local layout check for QNX 8.0 image filesystems. If your build grows, how much changed inside the files and how much of the address range is unlisted?

## Run the sample

Open index.html in Chrome or Edge. No install, server or network is needed. The synthetic dashboard image grows by 38,912 bytes. Added content accounts for 18,432 bytes of the increase. The other 20,480 bytes fall in a gap before the new font. A gap is a reason to inspect the layout, not a promise of recoverable space.

For the command line, install Node.js 24. Run these commands in the project folder.

    node --test tests.js
    node check.js --sample

The sample deliberately exits with status 1. Its listed layout ends at exclusive offset 149,504, exceeding the 131,072-byte budget.

## Compare two QNX 8.0 images directly

Open a QNX SDP 8.0 command prompt on Windows and use two complete IFS builds for the same board or QEMU target. Run the following command from the project folder with Node.js 24. The last argument sets the budget in bytes. This example allows 8 MiB.

    node check.js --ifs baseline.ifs candidate.ifs 8388608 > result.json

Packlight runs the SDK's dumpifs utility once per image and reads the default listing in memory. The utility must be installed in `%QNX_HOST%\usr\bin`. The command reads both images locally and writes only the comparison to standard output. Paths and layout information appear in the JSON, so review it before sharing.

Exit code 0 means the candidate fits the budget. Code 1 means it exceeds the budget. Code 2 indicates an input or tool error. Each listing has a 4 MiB limit and a 60-second timeout. Tests use a simulated SDK process to check argument handling and failure cases. The direct workflow has yet to be verified with a live SDK and real QNX images.

## Use your own reports

Packlight runs on a Windows host. The input can come from a QNX SDP 8.0 build targeting QEMU or a board. Use the SDP environment and an active license to run dumpifs on two unfiltered images for the same target. In cmd.exe, redirect the default text output as shown below. Keep copies of the full reports. Do not use verbose, extract or CSV mode.

    dumpifs baseline.ifs > baseline.txt
    dumpifs candidate.ifs > candidate.txt
    node check.js baseline.txt candidate.txt 8388608 > result.json

The last argument is a positive limit in bytes. CI can keep the JSON as an artifact. Exit status 0 means the layout fits, 1 means it exceeds the limit, and 2 indicates an input or usage error. The web view reads the same files via “Compare two dumpifs reports”. Each file can be up to 4 MiB in UTF-8. The paths in exported JSON can identify your build, so keep reports private.

## How the check works

In report.js, parse reads the hexadecimal offsets and sizes in the [QNX SDP 8.0 dumpifs format](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.utilities/topic/d/dumpifs.html). It keeps the startup and image headers, skips unsized directory markers and merges overlapping ranges before counting occupied bytes. The largest exclusive end offset is the extent. Subtract occupied bytes from the extent to get the unlisted range total. The limit applies to the extent.

`compare` matches items by name. If the size and offset both change, the table shows Resized and the JSON retains both offsets. Duplicate names cause an error. Equal sizes and offsets do not prove equal contents. A truncated report can still be valid input. Check the source before relying on the result.

## Check a local QNX SDP installation

With QNX SDP 8.0 configured, run the hardware-independent check on the host.

    node sdk-check.js

The check creates two small data-only image filesystems with mkifs. It enlarges one file by 4,096 bytes, then runs the same dumpifs comparison used by the CLI. It verifies the reported size change and tests both sides of the candidate budget boundary. A successful run prints a JSON summary with image hashes. These images contain no operating system and cannot boot. This check requires a local SDK and has only been tested with simulated tool output.

References: [mkifs](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.utilities/topic/m/mkifs.html) and [dumpifs](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.utilities/topic/d/dumpifs.html).

## Verification

Tested offline on Windows with synthetic reports and checked against the default listing in the QNX manual. No QNX target was booted. This tool measures the listed layout. It cannot measure compressed storage size or infer the purpose of an unlisted range.
