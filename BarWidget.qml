import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Hyprland
import qs.Ui
import qs.Commons
import qs.Commons as Commons
import "StatusModel.js" as Status
import "Model.js" as Model
import "MarketModel.js" as Market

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
  readonly property bool snapshotVitalsFresh: !liveVitalsPort && Status.vitalsAreFresh(snapshot, now)
  readonly property var hyprClients: {
    var values = Hyprland.toplevels ? Hyprland.toplevels.values : []
    var list = []
    for (var i = 0; i < values.length; i++) {
      if (values[i] && values[i].lastIpcObject) list.push(values[i].lastIpcObject)
    }
    return list
  }
  readonly property bool runeliteRunning: Model.pickGame(hyprClients) !== null
  readonly property bool herbsReady: Status.routeReady(route)
  property var marketPrices: null
  property double marketFetchedAt: 0
  readonly property var marketTrades: Market.rankedTrades(marketPrices, now)
  readonly property var currentVitals: !runeliteRunning ? null
    : liveVitalsPort ? liveVitals : (snapshotVitalsFresh ? snapshot : null)
  readonly property string vitals: strings.t("status.vitals").arg(points(currentVitals?.hp)).arg(points(currentVitals?.prayer))
  readonly property string timerSummary: !snapshot || !route.rows.length ? strings.t("status.herbsUnavailable")
    : route.needsCheck ? strings.t("status.herbsCheck")
    : herbsReady ? strings.t("status.herbsReady") : strings.t("status.herbsGrowing").arg(minutes(route.eta))
  readonly property string herbLabel: !snapshot || !route.rows.length || herbsReady ? "󰹦"
    : route.needsCheck ? "󰹦 !" : "󰹦 " + strings.t("status.minutes").arg(minutes(route.eta))
  readonly property string summary: currentVitals
    ? strings.t("status.summary").replace("%1", timerSummary).replace("%2", vitals) : timerSummary
  readonly property var vitalColors: ({
    green: "#00E200",
    yellow: Commons.Color.warning,
    red: Commons.Color.urgent
  })

  onSnapshotPathChanged: snapshot = null
  onPopupOpenChanged: {
    if (!popupOpen) return
    now = Date.now()
    refreshMarket()
  }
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
    refreshMarket()
  }

  function refreshMarket() {
    var requestedAt = Date.now()
    if (!Market.shouldFetch(marketFetchedAt, marketFetch.running, requestedAt)) return
    marketFetchedAt = requestedAt
    marketFetch.command = Market.fetchCommand(requestedAt)
    marketFetch.running = true
  }

  // Focus the last played RuneLite, else the open Bolt launcher, else start Bolt.
  function openGame() {
    var target = Model.pickGame(hyprClients) || Model.pickLauncher(hyprClients)
    var command = Model.focusCommand(target ? target.address : "")
    if (command) Hyprland.dispatch(command)
    else Quickshell.execDetached(["bolt"])
  }

  function gp(value) {
    return value.toLocaleString(Qt.locale(I18n.formatLocale), "f", 0)
  }

  function marketStatus() {
    if (marketFetch.running) return strings.t("market.loading")
    if (marketTrades.state !== "trade") return strings.t("market." + marketTrades.state)
    var tradedAt = Math.min.apply(null, marketTrades.trades.map(function (trade) { return trade.tradedAt }))
    return strings.t("market.age").arg(I18n.formatNumber(Math.max(0, Math.floor((now - tradedAt) / 60000))))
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

  function minutes(eta) {
    return I18n.formatNumber(Math.ceil(eta / 60000))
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
    running: root.popupOpen || root.snapshotVitalsFresh || root.route.eta > 0
    onTriggered: {
      root.now = Date.now()
      // Market.shouldFetch limits this to one request a minute.
      if (root.popupOpen) root.refreshMarket()
    }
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

  Process {
    id: marketFetch
    stdout: StdioCollector {
      waitForEnd: true
      onStreamFinished: {
        root.now = Date.now()
        // A failed refresh keeps the last prices; rankedTrades drops them once stale.
        root.marketPrices = Market.parsePrices(text) || root.marketPrices
      }
    }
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
    labelVisible: false
    hasVisualContent: true
    fixedWidth: button.vertical ? button.barSize : pill.implicitWidth + 2 * button.scaledHorizontalMargin
    fixedHeight: button.vertical ? pill.implicitWidth + 2 * button.scaledHorizontalMargin : button.barSize
    tooltipText: strings.t("status.tooltip").replace("%1", root.summary)
    onPressed: function(mouseButton) {
      if (mouseButton === Qt.LeftButton) root.popupOpen = !root.popupOpen
      else if (mouseButton === Qt.MiddleButton) root.openGame()
      else if (mouseButton === Qt.RightButton) root.refreshStatus()
    }

    Rectangle {
      id: pill
      anchors.centerIn: parent
      implicitWidth: readings.implicitWidth + 2 * Style.space(8)
      implicitHeight: readings.implicitHeight + Style.space(4)
      radius: height / 2
      color: Util.alpha(button.foreground, 0.10)
      border.color: Util.alpha(button.foreground, 0.22)
      rotation: button.vertical ? -90 : 0
      scale: button.pressScale

      Row {
        id: readings
        anchors.centerIn: parent
        spacing: Style.space(8)

        Reading {
          text: root.herbLabel
          color: root.herbsReady ? root.vitalColors.green
            : Status.timerHighlighted(root.route) ? Commons.Color.warning : button.foreground
        }

        Reading {
          visible: root.currentVitals?.hp != null
          text: "󰋑 " + (root.currentVitals?.hp ? I18n.formatNumber(root.currentVitals.hp.current) : "")
          color: root.vitalColors[Status.healthTone(root.currentVitals?.hp)] ?? button.foreground
        }

        Reading {
          visible: root.currentVitals?.prayer != null
          text: "󰕹 " + (root.currentVitals?.prayer ? I18n.formatNumber(root.currentVitals.prayer.current) : "")
          color: root.vitalColors[Status.prayerTone(root.currentVitals?.prayer)] ?? button.foreground
        }
      }
    }
  }

  PopupCard {
    id: popup
    anchorItem: root
    bar: root.bar
    owner: root
    open: root.popupOpen
    contentWidth: popup.fittedContentWidth(Style.space(402))
    contentHeight: popup.fittedContentHeight(details.implicitHeight)

    Column {
      id: details
      width: parent.width
      spacing: Style.space(8)

      Column {
        id: marketSection
        width: parent.width
        spacing: Style.space(2)
        // A mapped Wayland popup can keep its loading frame if the results resize it.
        readonly property int rowGap: Style.space(8)
        height: Math.max(implicitHeight, marketTitle.implicitHeight * (2 + 3 * Market.TOP_TRADES)
          + spacing * (Market.TOP_TRADES + 1) + rowGap * (Market.TOP_TRADES - 1))

        DetailText {
          id: marketTitle
          text: strings.t("market.title")
          opacity: 0.7
        }

        Repeater {
          model: root.popupOpen ? root.marketTrades.trades : []
          Column {
            required property var modelData
            required property int index
            width: marketSection.width
            topPadding: index ? marketSection.rowGap : 0

            DetailText {
              text: strings.t("market.rank").arg(I18n.formatNumber(index + 1)).arg(modelData.seed).arg(modelData.sapling)
              font.bold: true
            }

            DetailText {
              text: strings.t("market.prices").arg(root.gp(modelData.buy)).arg(root.gp(modelData.sell))
            }

            DetailText {
              text: strings.t("market.profit").arg(root.gp(modelData.quantity))
                .arg(root.gp(modelData.each)).arg(root.gp(modelData.total))
              color: root.vitalColors.green
            }
          }
        }

        DetailText {
          text: root.marketStatus()
          opacity: 0.7
        }
      }

      Rectangle {
        width: parent.width
        height: 1
        color: Util.alpha(Commons.Color.popups.text, 0.18)
      }

      DetailText {
        visible: root.currentVitals !== null
        text: root.vitals
        font.bold: true
      }

      DetailText {
        visible: !root.snapshotPath || !root.snapshot || (root.runeliteRunning && !root.liveVitalsPort && !root.snapshotVitalsFresh)
        text: !root.snapshotPath ? strings.t("status.configure")
          : !root.snapshot ? strings.t("status.waiting")
          : strings.t("status.stale")
      }

      DetailText {
        visible: root.runeliteRunning && root.liveVitalsPort > 0 && !root.liveVitals
        text: strings.t("status.liveVitalsUnavailable")
      }

      DetailText {
        visible: root.snapshotPath !== "" && !root.herbPatches.length
        text: strings.t("status.configureRoute")
      }

      DetailText {
        visible: root.route.rows.length > 0
        text: root.timerSummary
        font.bold: true
      }

      Repeater {
        model: root.popupOpen ? root.route.rows : []
        DetailText {
          required property var modelData
          text: strings.t("status.patchRow").arg(modelData.name).arg(root.patchStatus(modelData))
        }
      }
    }
  }

  component Reading: Text {
    textFormat: Text.PlainText
    font.family: button.fontFamily
    font.pixelSize: button.fontSize
    renderType: Text.NativeRendering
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
