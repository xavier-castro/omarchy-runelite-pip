import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Hyprland
import qs.Ui
import qs.Commons
import qs.Commons as Commons
import "StatusModel.js" as Status
import "Model.js" as Model

BarWidget {
  id: root
  moduleName: "xavier-castro.runelite-pip"
  implicitWidth: button.implicitWidth
  implicitHeight: button.implicitHeight

  property bool popupOpen: false
  property var snapshot: null
  property var liveVitals: null
  property var vitalsRequest: null
  property double now: Date.now()

  property var savedSettings: null
  property bool settingsLoaded: false
  readonly property string settingsPath: moduleName === "xavier-castro.runelite-pip"
    ? (Quickshell.env("XDG_STATE_HOME") || Quickshell.env("HOME") + "/.local/state")
      + "/omarchy-runelite-pip/settings.json" : ""
  readonly property var statusSettings: Status.resolveSettings(settings, savedSettings)
  onStatusSettingsChanged: {
    if (settingsLoaded) saveSettings.restart()
  }
  readonly property string snapshotPath: statusSettings?.snapshotPath ?? ""
  readonly property int liveVitalsPort: statusSettings?.liveVitalsPort ?? 0
  readonly property var herbPatches: statusSettings?.herbPatches ?? []
  readonly property var route: Status.summarizeRoute(snapshot && snapshot.herbs, herbPatches, now)
  readonly property var birdhouseRoute: Status.summarizeRoute(snapshot && snapshot.birdhouses, Status.BIRDHOUSE_SPACES, now)
  readonly property bool snapshotVitalsFresh: !liveVitalsPort && Status.vitalsAreFresh(snapshot, now)
  readonly property bool runeliteRunning: {
    var clients = Hyprland.toplevels ? Hyprland.toplevels.values : []
    for (var i = 0; i < clients.length; i++) {
      if (Model.isGame(clients[i].lastIpcObject)) return true
    }
    return false
  }
  readonly property var currentVitals: !runeliteRunning ? null
    : liveVitalsPort ? liveVitals : (snapshotVitalsFresh ? snapshot : null)
  readonly property string vitals: formatVitals(strings.t("status.hp"), strings.t("status.prayer"))
  readonly property string timerSummary: strings.t("status.summary")
    .replace("%1", timerText(route, strings.t("status.herbs")))
    .replace("%2", timerText(birdhouseRoute, strings.t("status.birdhouses")))
  readonly property string summary: currentVitals
    ? strings.t("status.summary").replace("%1", timerSummary).replace("%2", vitals) : timerSummary
  readonly property var vitalColors: ({
    green: "#00E200",
    yellow: Commons.Color.warning,
    red: Commons.Color.urgent
  })

  onSnapshotPathChanged: snapshot = null
  onLiveVitalsPortChanged: {
    clearVitalsRequest()
    liveVitals = null
  }

  function clearVitalsRequest() {
    vitalsTimeout.stop()
    var request = vitalsRequest
    if (!request) return
    vitalsRequest = null
    request.onreadystatechange = null
    request.abort()
  }

  function refreshStatus() {
    now = Date.now()
    if (snapshotPath) snapshotFile.reload()
    clearVitalsRequest()
    if (liveVitalsPort > 0) fetchLiveVitals()
    Hyprland.refreshToplevels()
  }

  function fetchLiveVitals() {
    if (vitalsRequest) return
    var request = new XMLHttpRequest()
    vitalsRequest = request
    request.onreadystatechange = function () {
      if (request.readyState !== XMLHttpRequest.DONE) return
      request.onreadystatechange = null
      vitalsTimeout.stop()
      vitalsRequest = null
      root.liveVitals = request.status === 200 ? Status.parseLiveVitals(request.responseText, Date.now()) : null
    }
    request.open("GET", "http://127.0.0.1:" + liveVitalsPort + "/stats.json")
    vitalsTimeout.restart()
    request.send()
  }

  function close() { popupOpen = false }

  function points(value) {
    return value ? strings.t("status.points").arg(I18n.formatNumber(value.current))
      .arg(I18n.formatNumber(value.maximum)) : strings.t("status.unavailable")
  }

  function formatVitals(hpLabel, prayerLabel) {
    return strings.t("status.vitals").replace("%1", hpLabel).replace("%2", points(currentVitals && currentVitals.hp))
      .replace("%3", prayerLabel).replace("%4", points(currentVitals && currentVitals.prayer))
  }

  function minutes(eta) {
    return I18n.formatNumber(Math.ceil(eta / 60000))
  }

  function timerText(timerRoute, label) {
    if (!timerRoute.rows.length || !snapshot) return strings.t("status.herbsUnavailable").replace("%1", label)
    if (timerRoute.needsCheck) return strings.t("status.herbsCheck").replace("%1", label)
    if (timerRoute.eta > 0) return strings.t("status.herbsGrowing").replace("%1", label).replace("%2", minutes(timerRoute.eta))
    return strings.t("status.herbsReady").replace("%1", label)
  }

  function patchStatus(patch) {
    if (patch.state === "growing") return strings.t("status.patch.growing").arg(minutes(patch.eta))
    return strings.t("status.patch." + patch.state)
  }

  Translations { id: strings; directory: Qt.resolvedUrl("i18n") }

  FileView {
    id: settingsStore
    path: root.settingsPath
    printErrors: false
    blockLoading: true
    atomicWrites: true
  }

  Component.onCompleted: {
    if (!settingsPath) return
    savedSettings = Status.parseSavedSettings(settingsStore.text())
    settingsLoaded = true
    saveSettings.restart()
  }

  Timer {
    id: saveSettings
    interval: 250
    onTriggered: {
      if (!root.settingsLoaded || !root.settingsPath) return
      var serialized = JSON.stringify({ schemaVersion: 1, settings: root.statusSettings })
      if (settingsStore.text() !== serialized) settingsStore.setText(serialized)
      if (JSON.stringify(root.savedSettings) !== JSON.stringify(root.statusSettings))
        root.savedSettings = root.statusSettings
    }
  }

  FileView {
    id: snapshotFile
    path: root.snapshotPath
    printErrors: false
    watchChanges: true
    onFileChanged: reload()
    onLoaded: {
      root.now = Date.now()
      root.snapshot = Status.parseSnapshot(text())
    }
    onLoadFailed: root.snapshot = null
  }

  Timer {
    interval: 1000
    repeat: true
    running: root.snapshotVitalsFresh || root.route.eta > 0 || root.birdhouseRoute.eta > 0
    onTriggered: root.now = Date.now()
  }

  Timer {
    interval: 5000
    repeat: true
    running: root.snapshotPath !== "" && !root.snapshot
    onTriggered: snapshotFile.reload()
  }

  Timer {
    interval: root.liveVitals ? 250 : 1500
    running: root.liveVitalsPort > 0
    repeat: true
    triggeredOnStart: true
    onTriggered: root.fetchLiveVitals()
  }

  Timer {
    id: vitalsTimeout
    interval: 750
    onTriggered: {
      root.clearVitalsRequest()
      root.liveVitals = null
    }
  }

  WidgetButton {
    id: button
    anchors.fill: parent
    bar: root.bar
    text: button.vertical ? "󰔛" : ""
    labelVisible: button.vertical
    hasVisualContent: true
    fixedWidth: button.vertical ? -1 : barReading.implicitWidth + 2 * button.scaledHorizontalMargin
    tooltipText: strings.t("status.tooltip").replace("%1", root.summary)
    onPressed: function(mouseButton) {
      if (mouseButton === Qt.LeftButton) root.popupOpen = !root.popupOpen
      else if (mouseButton === Qt.RightButton) root.refreshStatus()
    }

    Row {
      id: barReading
      visible: !button.vertical
      anchors.centerIn: parent
      spacing: Style.space(5)
      scale: button.pressScale

      StatusIndicator {
        id: herbReading
        pill: true
        text: root.timerText(root.route, "󰹦")
        foreground: Status.timerHighlighted(root.route) ? Commons.Color.warning : button.foreground
        labelFont.family: button.fontFamily
        labelFont.pixelSize: button.fontSize
      }

      StatusIndicator {
        pill: true
        text: root.timerText(root.birdhouseRoute, "󱗆")
        foreground: Status.timerHighlighted(root.birdhouseRoute) ? Commons.Color.warning : button.foreground
        labelFont: herbReading.labelFont
      }

      VitalsLine {
        pills: true
        hpLabel: "󰋑"
        prayerLabel: "󰕹"
        foreground: button.foreground
        labelFont: herbReading.labelFont
      }
    }
  }

  PopupCard {
    id: popup
    anchorItem: root
    bar: root.bar
    owner: root
    open: root.popupOpen
    contentWidth: popup.fittedContentWidth(Style.space(300))
    contentHeight: popup.fittedContentHeight(details.implicitHeight)

    Column {
      id: details
      width: parent.width
      spacing: Style.space(8)

      VitalsLine {
        hpLabel: strings.t("status.hp")
        prayerLabel: strings.t("status.prayer")
        foreground: Commons.Color.popups.text
        labelFont.family: Style.font.family
        labelFont.pixelSize: Style.font.body
        labelFont.bold: true
      }

      DetailText {
        visible: !root.snapshotPath || !root.snapshot || (!root.liveVitalsPort && !root.snapshotVitalsFresh)
        text: !root.snapshotPath ? strings.t("status.configure")
          : !root.snapshot ? strings.t("status.waiting")
          : strings.t("status.stale")
      }

      DetailText {
        visible: root.liveVitalsPort > 0 && !root.liveVitals
        text: strings.t("status.liveVitalsUnavailable")
      }

      DetailText {
        visible: root.snapshotPath !== ""
        text: !root.herbPatches.length ? strings.t("status.configureRoute") : strings.t("status.estimate")
      }

      DetailText { text: strings.t("status.herbs") }

      Repeater {
        model: root.popupOpen ? root.route.rows : []
        DetailText {
          required property var modelData
          text: strings.t("status.patchRow").arg(modelData.name).arg(root.patchStatus(modelData))
        }
      }

      DetailText { text: strings.t("status.birdhouses") }

      Repeater {
        model: root.popupOpen ? root.birdhouseRoute.rows : []
        DetailText {
          required property var modelData
          text: strings.t("status.patchRow").arg(modelData.name).arg(root.patchStatus(modelData))
        }
      }
    }
  }

  component VitalsLine: Row {
    id: line
    visible: root.currentVitals !== null
    required property string hpLabel
    required property string prayerLabel
    required property color foreground
    property bool pills: false
    property font labelFont
    spacing: pills ? Style.space(5) : 0

    StatusIndicator {
      pill: line.pills
      text: line.hpLabel + " " + root.points(root.currentVitals?.hp)
      foreground: root.vitalColors[Status.healthTone(root.currentVitals?.hp)] ?? line.foreground
      labelFont: line.labelFont
    }

    StatusIndicator {
      visible: !line.pills
      text: " · "
      foreground: line.foreground
      labelFont: line.labelFont
    }

    StatusIndicator {
      pill: line.pills
      text: line.prayerLabel + " " + root.points(root.currentVitals?.prayer)
      foreground: root.vitalColors[Status.prayerTone(root.currentVitals?.prayer)] ?? line.foreground
      labelFont: line.labelFont
    }
  }

  component StatusIndicator: Rectangle {
    id: indicator
    required property string text
    required property color foreground
    property font labelFont
    property bool pill: false

    implicitWidth: Math.ceil(reading.implicitWidth) + (pill ? 2 * Style.space(7) : 0)
    implicitHeight: Math.ceil(reading.implicitHeight) + (pill ? Style.space(4) : 0)
    radius: pill ? height / 2 : 0
    color: pill ? Util.alpha(foreground, 0.13) : "transparent"
    border.width: pill ? 1 : 0
    border.color: Util.alpha(foreground, 0.42)

    Text {
      id: reading
      anchors.centerIn: parent
      textFormat: Text.PlainText
      text: indicator.text
      color: indicator.foreground
      font: indicator.labelFont
      renderType: Text.NativeRendering
    }
  }

  component DetailText: Text {
    width: parent.width
    wrapMode: Text.Wrap
    textFormat: Text.PlainText
    color: Commons.Color.popups.text
    font.family: Style.font.family
    font.pixelSize: Style.font.body
  }
}
