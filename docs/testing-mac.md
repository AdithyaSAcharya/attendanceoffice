# Clockdesk Training 0.5.0

The preview runs locally in simulation mode. Use fictitious records only. No physical reader or Aadhaar service is needed. There is no connection to your office database.

## Choose a build

Check Apple menu > About This Mac. An Apple M-series chip uses arm64. An Intel processor uses x64. The included Electron bundle declares macOS 12 as its minimum. Use a current supported macOS version. The preview uses ad-hoc signatures and has no Apple Developer ID or notarization. macOS may prevent opening it. Follow your organisation’s security policy. Do not disable system security.

Unzip the matching file in Finder and move Clockdesk Training.app to Applications. Open the app. If installation is restricted, an alternative for developers is the source package. Use Node 24, run npm ci and npm start in the extracted folder. This needs internet for dependency downloads. For a native Mac build on macOS use npm run build followed by npm run mac. The packaged Mac build and development mode both simulate scans. They may use different training profiles.

## Test the office workflow

1. Select Admin if necessary. On first use enter an operator name and choose a password with at least 12 characters. The password is shared by the single administrator account. The operator name is self-reported and the computer username is also recorded. Use a fictitious operator for this test.
2. In Schedule > Holidays, add today as a sample holiday before any attendance entries. Create two synthetic employees, TEST01 and TEST02, starting today.
3. In Today, check in TEST01. A blank reason should fail. Enter “Approved holiday shift” and confirm. After the minute changes, check out with a reason. Filter by Worked on holiday and verify the overtime equals the completed duration. TEST02 stays off until a punch is recorded.
4. In Employees, select Enroll beside TEST02. This saves a synthetic marker. Lock the screen, enter TEST02 as the synthetic ID and select Check in. Check out in a later minute. An unknown ID must fail.
5. Sign in and search History for TEST02 and Simulation. Check enrollment, times, employee, method and operator. Remove the test enrollment and check History again. No biometric material appears in the log.
6. In Reports export the day and inspect the holiday column. Use Settings to save a training backup, then restore it under the same profile. Backups are separate from Windows live data.
