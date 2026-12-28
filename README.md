# coffee-roasting-timer-v4.0
Coffee Roasting Timer v4.0 - "Easily time your roast and track your development time with standard targets."
My thanks to the original developer coffeeroastingtimer.
The app has some additions from https://maski69.github.io/coffee-roasting-timer-v3.1/ and a myriad of layout and functionality fixes.
## During a roast

Start begins the roast, and Drop ends it: the clock stops at the drop time and the first button becomes Reset.

Yellow and First Crack lock once marked, so a second press does not move them.
Undo reverses the latest mark. A drop can be undone for 30 seconds, and the clock carries on as if it had not stopped.
Cancel roast stops without saving. Cancel and Reset can both be undone until you press Start again.

After First Crack, the development percentage, development time and next target time are shown beside or below the clock. The Development % label turns orange above 15% and red above 25%, the first and last listed targets.

The buttons work like keys on a panel. Before Start, the stage buttons are pale. During a roast, the ones you can press are raised and in full color. A marked step stays pressed in and shows its time, and a skipped one turns gray.

On a phone, the clock, the buttons and the drying and Maillard times are on one screen during a roast. To make room, the panel below the buttons leaves out what is already shown above it: the Yellow and First Crack times are on their buttons, and the development time and percentage are under the clock, where the percentage takes on the orange or red. All of the labels come back after Drop.

The band above the buttons shows the roast to scale: blue for drying, orange for Maillard and green for development. After First Crack, its marks are the listed drop times. After Drop it fills the full width, so the colors match the percentages. Drying is gray if Yellow was not marked before First Crack or Drop.

The bean on the band turns yellow at Yellow, and brown and split at First Crack. The band is hidden on a phone held sideways, to leave room for the buttons.

The bean drum turns while a roast is running. Its beans change color as you mark each stage, crack over the first 25 seconds after First Crack, and fall into the cooling tray at Drop. The colors follow your marks and the clock: nothing is measured. The button in its corner pauses the animation, and the browser remembers that. The beans also stay still if your device is set to reduce motion. On a phone the drum is a small window beside the clock. It is hidden on wide, short screens, such as a large phone held sideways.

On a keyboard, press Y for Yellow, F for First Crack and D for Drop. The keys do nothing while you are typing in a field.

If the page is reloaded or closed during a roast, the roast resumes when you open it again in the same browser within 2 hours of starting. A finished roast also comes back, until you press Reset, so you can still add its weights.

The screen stays on while a roast is running, if the page is served over HTTPS and the browser supports it. The device may refuse on low battery.
Tabs open on the timer in the same browser share one roast: a press in one shows in the others.

If the device's clock is set back during a roast, the timer carries on from where it was.

If a file fails to load, the page says so. Reload it before you start.

## CSV export behavior

Each completed roast is saved in the browser until you export it. The Export CSV button shows how many are waiting. Roasts under 1 minute are not saved.
Times in the CSV are written as minutes:seconds, such as 4:30, and percentages have one decimal.
Marks you skip are left blank in the CSV, along with the times and percentages that depend on them.

When you click Export CSV, the app downloads one CSV with every waiting roast. Exported roasts are kept until the next roast is saved, so you can use Export again if the file was lost.

The bean and weights are under Coffee Details. Press that heading to hide or show them; the browser remembers your choice. On a phone the section is above the timeline, and it closes at Start to make room; press the heading if you need it during a roast. Undo Reset opens the section, so you can add a missing roast weight.

You can enter or change the bean and weights after the drop: they are added to the saved roast until you press Reset, which also clears the roast weight. To add a weight after that, press Undo Reset.

If you change a roast after exporting it, it waits for export again.

Weights are in grams. The weight loss is calculated as you type. Weights must be above 0, and the roast weight cannot be more than the green weight. Otherwise the weights are left blank in the CSV.

If browser storage is full or blocked, the app says so when you press Start, and the browser asks before you leave the page. Export first, or the roast is lost.

A bean name that starts with =, +, - or @ gets a leading apostrophe in the CSV, so a spreadsheet does not run it as a formula. Bean names can be up to 120 characters.
