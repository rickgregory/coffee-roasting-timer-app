window.onload=function() {
  // Epoch milliseconds, 0 until marked. Everything on screen is derived from these.
  var startTime = 0;
  var yellowTime = 0;
  var firstCrackTime = 0;
  var dropTime = 0;

  var tick = 0;
  var clearedRoast = null;      // what Undo brings back after Cancel roast or Reset
  var removedRoasts = [];       // exported roasts that this roast's drop cleared out
  var memoryRoasts = null;      // stands in for storage while it is full or blocked
  var undoDropUntil = 0;
  var undoDropTimeout = 0;
  var startButtonReadyAt = 0;
  var undoReadyAt = 0;
  var storedRoast = null;       // the stored roast as this tab last wrote or read it
  var roastNotStored = false;   // storage is full or blocked, so a reload would lose it
  var wakeLock = null;
  var wakeLockPending = false;
  var drum = null;              // decoration: everything works without it
  var clockAdded = 0;
  var lastDate = Date.now();
  var lastUptime = performance.now();

  var MIN_SAVED_ROAST = 60 * 1000;            // shorter runs are slips or tests
  var MAX_RESUMED_ROAST = 2 * 60 * 60 * 1000; // older ones were abandoned
  var UNDO_DROP_WINDOW = 30 * 1000;
  var START_GUARD = 3000;       // Start turns into Cancel roast under the same finger
  var REPEAT_GUARD = 1000;

  var USUAL_ROAST = 12 * 60 * 1000;           // length of the empty roast band

  var STORAGE_FAILED = "Not saved: browser storage is full or blocked. Export before you leave this page.";

  var developmentTargets = [
    { id: "#lowest", percent: 15 },
    { id: "#lower", percent: 17.5 },
    { id: "#low", percent: 20 },
    { id: "#mid", percent: 22.5 },
    { id: "#high", percent: 25 }
  ];

  var roastStorageKey = "coffeeRoastingTimer.pendingExport.v2";
  var legacyRoastStorageKey = "coffeeRoastingTimer.history.v1";
  var activeRoastStorageKey = "coffeeRoastingTimer.activeRoast.v1";
  var detailsStorageKey = "coffeeRoastingTimer.coffeeDetails.v2";

  var details = document.getElementById("coffee-details");
  var detailsFolded; // closed by the app for a roast, on a phone
  var phone = window.matchMedia("(max-width: 767px)");

  var EMPTY = "\u2013"; // a figure with no value yet

  function isRunning() {
    return startTime != 0 && dropTime == 0;
  }

  /* Wall time, so a roast keeps time while the device sleeps. If the device's clock
     is set back mid-roast, the lost time is added, so the roast never runs backward. */
  function currentTime() {
    var date = Date.now();
    var uptime = performance.now();
    var setBack = lastDate + (uptime - lastUptime) - date;

    if (setBack > 1000) {
      clockAdded += setBack;
    }
    lastDate = date;
    lastUptime = uptime;
    return date + clockAdded;
  }

  /* Roast events */

  function startRoast() {
    startTime = Math.round(currentTime());
    clearedRoast = null;
    removedRoasts = [];
    startButtonReadyAt = performance.now() + START_GUARD;
    setSaveStatus("");
    roastChanged();
    if (roastNotStored) {
      setSaveStatus("Keep this page open: browser storage is full or blocked, so a reload would lose this roast.", true);
    }
  }

  function markYellow() {
    if (!isRunning() || yellowTime || firstCrackTime) {
      return;
    }

    yellowTime = Math.round(currentTime());
    setSaveStatus("Yellow marked at " + formatTime((yellowTime - startTime) / 1000) + ".");
    roastChanged();
  }

  function markFirstCrack() {
    if (!isRunning() || firstCrackTime) {
      return;
    }

    firstCrackTime = Math.round(currentTime());
    setSaveStatus("First Crack marked at " + formatTime((firstCrackTime - startTime) / 1000) + ".");
    roastChanged();
  }

  function drop() {
    if (!isRunning()) {
      return;
    }

    dropTime = Math.round(currentTime());
    undoDropUntil = performance.now() + UNDO_DROP_WINDOW;
    undoDropTimeout = setTimeout(endUndoDrop, UNDO_DROP_WINDOW);
    roastChanged();

    if (!longEnoughToSave()) {
      setSaveStatus("Not saved: the roast was under 1 minute.");
    } else if (saveRoastRecord()) {
      setSaveStatus("Batch saved for export at " + new moment(dropTime).format('h:mm:ss a') + "." +
        ($("#roast-weight").val() === "" ? " Add the roast weight in Coffee Details." : ""));
    } else {
      setSaveStatus(STORAGE_FAILED, true);
    }
  }

  function longEnoughToSave() {
    return dropTime - startTime >= MIN_SAVED_ROAST;
  }

  function cancelRoast() {
    clearRoast("Cancel");
    setSaveStatus("Roast canceled, not saved.");
    roastChanged();
  }

  function resetRoast() {
    var weightMissing = longEnoughToSave() && $("#roast-weight").val() === "";

    clearRoast("Reset");
    // Belongs to the finished batch: left in place, it would be saved with the next one.
    $("#roast-weight").val("");
    renderWeights(true);
    setSaveStatus(weightMissing ? "Roast weight not entered. Press Undo Reset to add it." : "");
    roastChanged();
  }

  function clearRoast(action) {
    clearedRoast = {
      action: action,
      start: startTime,
      yellow: yellowTime,
      firstCrack: firstCrackTime,
      drop: dropTime,
      bean: $("#bean").val(),
      greenWeight: $("#green-weight").val(),
      roastWeight: $("#roast-weight").val()
    };
    startButtonReadyAt = performance.now() + REPEAT_GUARD;
    startTime = 0;
    yellowTime = 0;
    firstCrackTime = 0;
    dropTime = 0;
    endUndoDrop();
  }

  /* Undo takes back the latest event only. The clock runs on wall time, so a
     roast picked up again shows the right time. */

  function undoableEvent() {
    if (dropTime) {
      return performance.now() < undoDropUntil ? "Drop" : "";
    }
    if (firstCrackTime) {
      return "First Crack";
    }
    if (yellowTime) {
      return "Yellow";
    }
    return clearedRoast ? clearedRoast.action : "";
  }

  function undo() {
    var undone = undoableEvent();
    var button = "#start-button";

    if (!undone || performance.now() < undoReadyAt) {
      return;
    }
    undoReadyAt = performance.now() + REPEAT_GUARD;

    if (undone == "Drop") {
      removeSavedRoast();
      dropTime = 0;
      endUndoDrop();
      button = "#drop-button";
    } else if (undone == "First Crack") {
      firstCrackTime = 0;
      button = "#first-crack-button";
    } else if (undone == "Yellow") {
      yellowTime = 0;
      button = "#yellow-button";
    } else {
      startTime = clearedRoast.start;
      yellowTime = clearedRoast.yellow;
      firstCrackTime = clearedRoast.firstCrack;
      dropTime = clearedRoast.drop;
      startButtonReadyAt = performance.now() + REPEAT_GUARD;
    }

    setSaveStatus(undone + " undone." + (dropTime ? "" : " The roast is still running."));
    if (undone == "Reset") {
      restoreBatchDetails();
      button = "#roast-weight";
    }
    if (undone == "Reset" || undone == "Cancel") {
      clearedRoast = null;
    }
    roastChanged();
    if (undone == "Reset") {
      details.open = true; // focus goes to a field inside
    }

    if (!undoableEvent()) {
      $(button).focus(); // the Undo button just went away
    }
  }

  function endUndoDrop() {
    clearTimeout(undoDropTimeout);
    undoDropUntil = 0;
    renderUndo();
  }

  // A roast weight typed since the Reset was meant for this roast, so it stays.
  function restoreBatchDetails() {
    var typedWeight = $("#roast-weight").val();

    $("#bean").val(clearedRoast.bean);
    $("#green-weight").val(clearedRoast.greenWeight);
    $("#roast-weight").val(typedWeight || clearedRoast.roastWeight);
    if (typedWeight) {
      updateSavedBatch();
    }
    renderWeights(true);
  }

  /* The roast on screen is stored as it happens, so a reload picks it up again.
     A finished one stays until Reset, so its weights can still be added. */

  function storeActiveRoast() {
    var roast = startTime ? JSON.stringify({
      start: startTime,
      yellow: yellowTime,
      firstCrack: firstCrackTime,
      drop: dropTime,
      bean: $("#bean").val(),
      greenWeight: $("#green-weight").val(),
      roastWeight: $("#roast-weight").val()
    }) : null;

    try {
      if (roast) {
        localStorage.setItem(activeRoastStorageKey, roast);
      } else {
        localStorage.removeItem(activeRoastStorageKey);
      }
      storedRoast = roast;
      roastNotStored = false;
    } catch (e) {
      // The timer still works, it just can't survive a reload.
      roastNotStored = !!roast;
    }
  }

  // Null if there is no roast in storage or it can't be read.
  function readStoredRoast() {
    var saved;

    try {
      storedRoast = localStorage.getItem(activeRoastStorageKey);
      saved = JSON.parse(storedRoast);
    } catch (e) {
      return null;
    }
    return saved && saved.start > 0 ? saved : null;
  }

  function showStoredRoast(saved) {
    function mark(time) {
      return time >= saved.start ? Number(time) : 0;
    }

    startTime = Number(saved.start);
    yellowTime = mark(saved.yellow);
    firstCrackTime = mark(saved.firstCrack);
    dropTime = mark(saved.drop);
    $("#bean").val(saved.bean || "");
    $("#green-weight").val(saved.greenWeight || "");
    $("#roast-weight").val(saved.roastWeight || "");
  }

  function resumeActiveRoast() {
    var saved = readStoredRoast();
    var age = saved ? currentTime() - saved.start : -1;

    if (!(age >= 0 && age < MAX_RESUMED_ROAST)) {
      return;
    }

    showStoredRoast(saved);
    setSaveStatus(dropTime ? "Last roast restored. You can still add its weights." : "Roast resumed.");
  }

  /* Tabs open on the timer share one roast. Otherwise a press in one would overwrite
     the roast running in another. */

  function followOtherTab(removed) {
    var before = storedRoast;
    var saved;

    if (roastNotStored) {
      return; // this tab holds the only copy of its roast
    }

    saved = readStoredRoast();
    if (storedRoast === before || (!saved && !removed)) {
      return;
    }

    clearedRoast = null;
    removedRoasts = [];
    startButtonReadyAt = performance.now() + REPEAT_GUARD;
    endUndoDrop();
    if (saved) {
      showStoredRoast(saved);
    } else {
      if (dropTime) {
        $("#roast-weight").val("");
      }
      startTime = 0;
      yellowTime = 0;
      firstCrackTime = 0;
      dropTime = 0;
    }
    setSaveStatus("Updated from another tab.");
    renderRoast();
    renderWeights(true);
  }

  /* Display */

  function roastChanged() {
    storeActiveRoast();
    renderRoast();
  }

  function renderRoast() {
    clearInterval(tick);
    if (isRunning()) {
      tick = setInterval(renderTimes, 100);
    }
    $(".panel-body").toggleClass("is-running", isRunning());
    foldDetails();
    renderControls();
    keepScreenAwake();
    renderDrum(false);
    renderTimes();
    setText("#date-timestamp", "Date: " + (dropTime ? new moment(dropTime).format('MMM Do YYYY, h:mm:ss a') : EMPTY));
  }

  function renderDrum(instantly) {
    if (drum) {
      drum.show({ start: startTime, yellow: yellowTime, firstCrack: firstCrackTime, drop: dropTime }, instantly);
    }
  }

  /* The screen stays on while a roast is running. Browsers offer this only over HTTPS,
     and drop it whenever the page is hidden. */
  function keepScreenAwake() {
    if (!navigator.wakeLock) {
      return;
    }

    if (!isRunning()) {
      if (wakeLock) {
        wakeLock.release();
        wakeLock = null;
      }
      return;
    }

    if (wakeLock || wakeLockPending || document.hidden) {
      return;
    }
    wakeLockPending = true;
    navigator.wakeLock.request("screen").then(function(lock) {
      wakeLockPending = false;
      wakeLock = lock;
      lock.addEventListener("release", function() {
        if (wakeLock === lock) {
          wakeLock = null;
        }
      });
      keepScreenAwake(); // the roast may have ended in the meantime
    }, function() {
      wakeLockPending = false; // refused, for example on low battery
    });
  }

  function renderControls() {
    var startButton = $("#start-button").removeClass("btn-primary btn-default");

    if (isRunning()) {
      startButton.text("Cancel roast").addClass("btn-default");
    } else if (dropTime) {
      startButton.text("Reset").addClass("btn-primary");
    } else {
      startButton.text("Start").addClass("btn-primary");
    }

    renderMark("#yellow-button", "Yellow", yellowTime, "Yellow / Maillard", firstCrackTime || dropTime);
    renderMark("#first-crack-button", "First Crack", firstCrackTime, "First Crack", dropTime);
    renderMark("#drop-button", "Drop", dropTime, "Drop", false);
    renderUndo();
  }

  // aria-disabled rather than disabled, so a keyboard user keeps their place.
  function renderMark(button, name, time, prompt, missed) {
    var label = prompt;

    if (time) {
      label = name + " " + formatTime((time - startTime) / 1000);
    } else if (missed) {
      label = name + " not marked";
    }

    $(button).text(label)
      .toggleClass("is-locked", !!(time || missed))
      .toggleClass("is-missed", !!(missed && !time))
      .toggleClass("is-waiting", !startTime)
      .attr("aria-disabled", time || missed || !startTime ? "true" : null);
  }

  function renderUndo() {
    var event = undoableEvent();

    if (event) {
      $("#undo-button").text("Undo " + event);
    }
    $("#undo-button").toggleClass("is-idle", !event);
  }

  function renderTimes() {
    var now = 0;
    var total = 0;

    if (startTime) {
      // Whole seconds while running, so the figures change together, once a second.
      now = dropTime || Math.max(
        startTime + Math.floor((currentTime() - startTime) / 1000) * 1000,
        yellowTime,
        firstCrackTime
      );
      total = now - startTime;
    }

    setText("#timer", (total < 10 * 60 * 1000 ? "0" : "") + formatTime(total / 1000));
    $(".roast").toggleClass("is-long", total >= 100 * 60 * 1000);
    renderPhases(now, total);
    renderDevelopment(now, total);
    renderBand(now, total);
  }

  /* The band is the roast to scale. While running it has room for a usual roast, or
     for the last target once First Crack sets it. After Drop the roast fills it, so
     each color's share is that phase's percentage. */

  function renderBand(now, total) {
    var lastTarget = firstCrackTime ? timeOfTarget(developmentTargets[developmentTargets.length - 1]) : 0;
    var scale = dropTime ? total : Math.max(USUAL_ROAST, total, lastTarget * 1.03);
    var dryingEnd = yellowTime || firstCrackTime || now;

    function share(millis) {
      return (scale > 0 ? millis / scale * 100 : 0).toFixed(2) + "%";
    }

    $("#band-drying")
      .toggleClass("is-missed", !yellowTime && !!(firstCrackTime || dropTime))
      .css("width", share(dryingEnd - startTime));
    $("#band-maillard").css("width", share(yellowTime ? (firstCrackTime || now) - yellowTime : 0));
    $("#band-development").css("width", share(firstCrackTime ? now - firstCrackTime : 0));

    $(".band-target").each(function(i) {
      $(this).css("left", share(firstCrackTime ? timeOfTarget(developmentTargets[i]) : scale));
    });
    $(".roast-band")
      .toggleClass("is-yellow", !!yellowTime)
      .toggleClass("is-cracked", !!firstCrackTime)
      .toggleClass("has-targets", !!firstCrackTime && !dropTime);
    $(".bean").css("left", "calc((100% - 32px) * " + (scale > 0 ? total / scale : 0).toFixed(4) + ")");
  }

  // Milliseconds from Start to the drop that gives this development percentage.
  function timeOfTarget(target) {
    return (firstCrackTime - startTime) / (1 - target.percent / 100);
  }

  function renderPhases(now, total) {
    var missed = !yellowTime && (firstCrackTime || dropTime) ? "not marked" : EMPTY;
    var drying = yellowTime - startTime;
    var maillard = (firstCrackTime || now) - yellowTime;

    setText("#drying", "Drying Total Time: " + (yellowTime ? formatTime(drying / 1000) : missed));
    setText("#drying-percent", "Drying %: " + (yellowTime ? percentOf(drying, total) + "%" : missed));
    setText("#yellow-time", "Yellow Starts: " + (yellowTime ? formatTime(drying / 1000) : missed));
    setText("#maillard", "Maillard Total Time: " + (yellowTime ? formatTime(maillard / 1000) : missed));
    setText("#maillard-percent", "Maillard %: " + (yellowTime ? percentOf(maillard, total) + "%" : missed));
  }

  function renderDevelopment(now, total) {
    var toFirstCrack = firstCrackTime - startTime;
    var development = now - firstCrackTime;
    var percent = firstCrackTime ? percentOf(development, total) : 0;
    var next = null;
    var missed = !firstCrackTime && dropTime ? "not marked" : EMPTY;

    $("#development-time")
      .toggleClass("label-warning", percent > developmentTargets[0].percent)
      .toggleClass("label-danger", percent > developmentTargets[developmentTargets.length - 1].percent);
    $("#readout-percent")
      .toggleClass("is-past", percent > developmentTargets[0].percent)
      .toggleClass("is-over", percent > developmentTargets[developmentTargets.length - 1].percent);

    $.each(developmentTargets, function(i, target) {
      var targetTime = timeOfTarget(target);

      setText(target.id, target.percent.toFixed(1) + "%: " + (firstCrackTime ? formatTime(targetTime / 1000) : EMPTY));
      if (firstCrackTime && !next && targetTime > total) {
        next = { label: target.percent.toFixed(1) + "% at", time: formatTime(targetTime / 1000) };
      }
    });

    if (!firstCrackTime) {
      setText("#first-crack", "First Crack Starts: " + missed);
      setText("#development", "Development (Time): " + missed);
      setText("#development-time", "Development %: " + missed);
      setReadout(EMPTY, EMPTY, "Next target", EMPTY);
      return;
    }

    setText("#first-crack", "First Crack Starts: " + formatTime(toFirstCrack / 1000));
    setText("#development", "Development (Time): " + formatTime(development / 1000));
    setText("#development-time", "Development %: " + percent + "%");

    if (dropTime) {
      next = { label: "Dropped at", time: formatTime(total / 1000) };
    } else if (!next) {
      next = { label: "Next target", time: "Past" };
    }
    setReadout(percent + "%", formatTime(development / 1000), next.label, next.time);
  }

  function setReadout(percent, time, nextLabel, nextTime) {
    setText("#readout-percent", percent);
    setText("#readout-time", time);
    setText("#readout-next-label", nextLabel);
    setText("#readout-next", nextTime);
  }

  function setText(selector, text) {
    var element = $(selector);

    if (element.text() !== text) {
      element.text(text);
    }
  }

  function percentOf(part, total) {
    return (total > 0 ? part / total * 100 : 0).toFixed(1);
  }

  /* Controls */

  // iPhones only show a button being pressed if the page listens for touches.
  document.addEventListener("touchstart", function() {}, { passive: true });

  $("#start-button").click(function() {
    if (performance.now() < startButtonReadyAt) {
      return;
    }

    if (isRunning()) {
      cancelRoast();
    } else if (dropTime) {
      resetRoast();
    } else {
      startRoast();
    }
  });

  $("#yellow-button").click(markYellow);
  $("#first-crack-button").click(markFirstCrack);
  $("#drop-button").click(drop);
  $("#undo-button").click(undo);

  // Same as pressing the buttons, so the same locks and Undo apply.
  $(document).on("keydown", function(event) {
    var button = { y: "#yellow-button", f: "#first-crack-button", d: "#drop-button" }[String(event.key).toLowerCase()];

    if (!button || event.originalEvent.repeat || event.ctrlKey || event.metaKey || event.altKey ||
        $(event.target).is("input")) {
      return;
    }
    $(button).click();
  });

  // Beans are weighed after the drop, so entries made then belong to the saved batch.
  $("#bean, #green-weight, #roast-weight").on("input", function() {
    renderWeights(false);
    if (startTime) {
      storeActiveRoast();
    }
    if (dropTime) {
      updateSavedBatch();
    } else if (!startTime && this.id == "roast-weight" && this.value !== "") {
      setSaveStatus("This weight is not added to a finished roast." +
        (undoableEvent() == "Reset" ? " Press Undo Reset to add it to the last one." : ""), true);
    }
  }).on("change", function() {
    renderWeights(true);
    // A warning says why the change needs attention, so it stays.
    if (dropTime && longEnoughToSave() && !$("#save-status").hasClass("is-warning")) {
      setSaveStatus(readWeights().problem ? "Roast saved without weights." : "Batch details saved with this roast.");
    }
  });

  $("#export-button").click(function() {
    exportHistoryCsv();
  });

  // The section stays as it was left. Only a press is remembered, not Undo Reset opening it,
  // and not a press during a roast on a phone, where the app had closed it.
  $("#coffee-details summary").click(function() {
    if (detailsFolded) {
      return;
    }
    try {
      localStorage.setItem(detailsStorageKey, this.parentNode.open ? "closed" : "open");
    } catch (error) {}
  });

  function restoreDetailsSection() {
    try {
      details.open = localStorage.getItem(detailsStorageKey) !== "closed";
    } catch (error) {}
  }

  /* On a phone the section is above the roast band, elsewhere beside or below the
     stage times. It is moved in the page itself, so the Tab key follows what is seen. */
  function placeDetails() {
    var focused = document.activeElement;

    if (phone.matches) {
      $(".roast-band").before(details);
    } else {
      $(".phases").after(details);
    }
    if (details.contains(focused)) {
      focused.focus(); // moving it drops the focus
    }
  }

  // Closed from Start to Reset on a phone, so the buttons and times fit one screen.
  function foldDetails() {
    var fold = phone.matches && startTime != 0;

    if (fold === detailsFolded) {
      return;
    }
    detailsFolded = fold;
    if (fold) {
      details.open = false;
    } else {
      restoreDetailsSection();
    }
  }

  // addListener, because older iPhones have no addEventListener here.
  phone.addListener(function() {
    placeDetails();
    foldDetails();
  });

  /* Weights */

  // Impossible weights come back blank, so they are never saved.
  function readWeights() {
    var green = $("#green-weight").val();
    var roast = $("#roast-weight").val();
    var invalid = $("#green-weight, #roast-weight").filter(function() {
      return this.validity.badInput || (this.value !== "" && !(Number(this.value) > 0));
    });
    var problem = "";

    if (invalid.length) {
      problem = "Weights not saved: enter numbers above 0.";
    } else if (green !== "" && roast !== "" && Number(roast) > Number(green)) {
      invalid = $("#green-weight, #roast-weight");
      problem = "Weights not saved: roast weight is above green weight.";
    }

    if (problem) {
      return { green: "", roast: "", loss: "", problem: problem, invalid: invalid };
    }
    return {
      green: green,
      roast: roast,
      loss: green !== "" && roast !== "" ? (100 * (green - roast) / green).toFixed(1) : "",
      problem: "",
      invalid: invalid
    };
  }

  // A half-typed weight can look wrong, so a new problem waits until the field is left.
  function renderWeights(showProblem) {
    var weights = readWeights();

    setText("#weight-loss", "Weight Loss: " + (weights.loss ? weights.loss + "%" : EMPTY));
    if (showProblem || !weights.problem) {
      $("#green-weight, #roast-weight").attr("aria-invalid", null);
      weights.invalid.attr("aria-invalid", "true");
      setText("#weight-note", weights.problem);
    }
  }

  function setSaveStatus(message, isWarning) {
    $("#save-status").text(message || "").toggleClass("is-warning", !!isWarning);
  }

  /* Saved roasts: each waits until it is exported, and is then kept until the next
     roast is saved, in case the file was not. */

  function saveRoastRecord() {
    var totalSeconds = (dropTime - startTime) / 1000;
    var dryingSeconds = yellowTime ? (yellowTime - startTime) / 1000 : null;
    var maillardEndTime = firstCrackTime || dropTime;
    var maillardSeconds = yellowTime ? (maillardEndTime - yellowTime) / 1000 : null;
    var developmentSeconds = firstCrackTime ? (dropTime - firstCrackTime) / 1000 : null;

    var record = {
      id: dropTime,
      date: new moment(dropTime).format('YYYY-MM-DD HH:mm:ss'),
      totalTime: formatTime(totalSeconds),
      yellowTime: yellowTime ? formatTime((yellowTime - startTime) / 1000) : "",
      firstCrackTime: firstCrackTime ? formatTime((firstCrackTime - startTime) / 1000) : "",
      dropTime: formatTime(totalSeconds),
      dryingTime: dryingSeconds == null ? "" : formatTime(dryingSeconds),
      dryingPercent: dryingSeconds == null || totalSeconds <= 0 ? "" : (dryingSeconds / totalSeconds * 100).toFixed(1),
      maillardTime: maillardSeconds == null ? "" : formatTime(maillardSeconds),
      maillardPercent: maillardSeconds == null || totalSeconds <= 0 ? "" : (maillardSeconds / totalSeconds * 100).toFixed(1),
      developmentTime: developmentSeconds == null ? "" : formatTime(developmentSeconds),
      developmentPercent: developmentSeconds == null || totalSeconds <= 0 ? "" : (developmentSeconds / totalSeconds * 100).toFixed(1)
    };

    var roasts = getRoasts();

    removedRoasts = roasts.filter(isExported);
    renderWeights(true);
    return writeRoasts(roasts.filter(isPending).concat(addBatchDetails(record)));
  }

  function addBatchDetails(record) {
    var weights = readWeights();

    record.bean = $("#bean").val() || "";
    record.greenWeight = weights.green;
    record.roastWeight = weights.roast;
    record.weightLossPercent = weights.loss;

    return record;
  }

  function updateSavedBatch() {
    var roasts = getRoasts();
    var record = roasts.filter(isOnScreen)[0];
    var wasExported;

    if (!longEnoughToSave()) {
      return;
    }
    if (!record) {
      setSaveStatus("Change not saved: this roast is no longer stored.", true);
      return;
    }

    wasExported = record.exported;
    record.exported = false;
    addBatchDetails(record);
    if (!writeRoasts(roasts)) {
      setSaveStatus(STORAGE_FAILED, true);
    } else if (wasExported) {
      setSaveStatus("Changed since the export. Export again to include it.", true);
    }
  }

  function removeSavedRoast() {
    var others = getRoasts().filter(function(roast) {
      return !isOnScreen(roast);
    });

    writeRoasts(removedRoasts.concat(others));
    removedRoasts = [];
  }

  function isOnScreen(roast) {
    return roast.id === dropTime;
  }

  function isExported(roast) {
    return !!roast.exported;
  }

  function isPending(roast) {
    return !roast.exported;
  }

  function getRoasts() {
    var roasts;

    if (memoryRoasts) {
      return memoryRoasts;
    }

    try {
      roasts = JSON.parse(localStorage.getItem(roastStorageKey));
      if (!roasts) {
        // The oldest format kept every roast, exported or not: only its last one counts.
        roasts = (JSON.parse(localStorage.getItem(legacyRoastStorageKey)) || []).slice(-1);
      }
    } catch (e) {
      return [];
    }

    // One damaged entry must not stop the others from being saved or exported.
    return Array.isArray(roasts) ? roasts.filter(function(roast) {
      return roast && typeof roast == "object";
    }) : [];
  }

  function writeRoasts(roasts) {
    try {
      localStorage.setItem(roastStorageKey, JSON.stringify(roasts));
      localStorage.removeItem(legacyRoastStorageKey);
      memoryRoasts = null;
    } catch (e) {
      memoryRoasts = roasts;
    }

    renderExport();
    return !memoryRoasts;
  }

  function renderExport() {
    var roasts = getRoasts();
    var pending = roasts.filter(isPending).length;

    $("#export-button").toggleClass("btn-export", pending > 0).toggleClass("btn-default", !pending);
    setText("#export-button", pending ? "Export CSV (" + pending + ")" : roasts.length ? "Export again" : "Export CSV");
  }

  function escapeCsvValue(value) {
    var safeValue = value;

    if (safeValue === null || safeValue === undefined) {
      safeValue = "";
    }

    safeValue = String(safeValue).replace(/"/g, '""');

    if (safeValue.indexOf(",") !== -1 || safeValue.indexOf("\n") !== -1 || safeValue.indexOf("\r") !== -1 || safeValue.indexOf('"') !== -1) {
      return '"' + safeValue + '"';
    }

    return safeValue;
  }

  // Spreadsheets run text that starts like a formula, so it gets a leading apostrophe.
  function plainText(value) {
    return /^\s*[=+@-]/.test(value) ? "'" + value : value;
  }

  function exportHistoryCsv() {
    var roasts = getRoasts();
    var pending = roasts.filter(isPending);
    var history = pending.length ? pending : roasts;
    var exportCount = history.length;

    if (history.length === 0) {
      setSaveStatus("Nothing to export yet. A roast is saved when you press Drop.");
      return;
    }

    var headers = [
      "Date",
      "Bean",
      "Total Time",
      "Yellow Time",
      "First Crack Time",
      "Drop Time",
      "Drying Time",
      "Drying %",
      "Maillard Time",
      "Maillard %",
      "Development Time",
      "Development %",
      "Green Weight",
      "Roast Weight",
      "Weight Loss %"
    ];

    var lines = [headers.join(",")];

    for (var i = 0; i < history.length; i++) {
      var row = history[i];
      lines.push([
        row.date,
        plainText(row.bean),
        row.totalTime,
        row.yellowTime,
        row.firstCrackTime,
        row.dropTime,
        row.dryingTime,
        row.dryingPercent,
        row.maillardTime,
        row.maillardPercent,
        row.developmentTime,
        row.developmentPercent,
        row.greenWeight,
        row.roastWeight,
        row.weightLossPercent
      ].map(escapeCsvValue).join(","));
    }

    var csvContent = "\ufeff" + lines.join("\r\n");
    var blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    var filename = "coffee-roasts-" + new moment().format("YYYYMMDD-HHmmss") + ".csv";
    var link = document.createElement("a");

    link.href = URL.createObjectURL(blob);
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    // Some browsers are still reading the file at this point.
    setTimeout(function() {
      URL.revokeObjectURL(link.href);
    }, 60 * 1000);
    $.each(history, function(i, roast) {
      roast.exported = true;
    });
    var stored = writeRoasts(roasts);
    endUndoDrop(); // the roast is in the file now
    setSaveStatus(exportCount + (isRunning() ? " earlier" : "") + " batch" + (exportCount === 1 ? "" : "es") +
      " exported to " + filename + (isRunning() ? ", without the roast in progress" : "") +
      (stored ? ". Kept here until your next roast is saved." : ". Browser storage is full or blocked, so check that the file was saved."),
      !stored);
  }

  function formatTime(seconds) {
    var m = Math.floor(seconds / 60);
    var s = Math.floor(seconds % 60);
    return m + ":" + (s < 10 ? "0" : "") + s;
  }

  $.each(developmentTargets, function() {
    $(".band-track").append('<span class="band-target"></span>');
  });

  // Fires only for changes made in other tabs. A null key means everything was cleared.
  $(window).on("storage", function(event) {
    var key = event.originalEvent.key;

    if (key === activeRoastStorageKey) {
      followOtherTab(true);
    } else if (key === roastStorageKey) {
      renderExport();
    }
  });

  // A sleeping tab can miss those events.
  $(document).on("visibilitychange", function() {
    if (!document.hidden) {
      followOtherTab(false);
      renderExport();
      keepScreenAwake();
    }
  });

  // Only when leaving would lose a roast. The browser words the question itself.
  $(window).on("beforeunload", function(event) {
    if ((isRunning() && roastNotStored) || (memoryRoasts && memoryRoasts.some(isPending))) {
      event.preventDefault();
      event.originalEvent.returnValue = "";
    }
  });

  placeDetails();
  resumeActiveRoast();
  renderRoast();
  renderWeights(true);
  renderExport();

  // Only from here on, so a restored roast appears in place instead of replaying.
  $(".roast-band").width();
  $(".roast-band").addClass("is-live");

  if (window.createBeanDrum) {
    drum = window.createBeanDrum(document.getElementById("drum"), currentTime);
    renderDrum(true);
  } else {
    $("#drum").prop("hidden", true);
  }

  window.timerReady = true;
}
