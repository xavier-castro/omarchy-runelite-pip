import QtQuick
import QtQuick.Effects
import QtQuick.Shapes
import Quickshell
import Quickshell.Io
import Quickshell.Hyprland
import qs.Ui
import qs.Commons
import qs.Commons as Commons
import "StatusModel.js" as Status
import "Model.js" as Model
import "MarketModel.js" as Market
import "MouseModel.js" as Mouse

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
  readonly property var trackedDailies: statusSettings?.dailies ?? []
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
  readonly property var game: Model.pickGame(hyprClients)
  readonly property bool runeliteRunning: game !== null
  property var marketPrices: null
  property double marketFetchedAt: 0
  readonly property var marketTrades: Market.rankedTrades(marketPrices, now)
  property var dailyPrices: null
  property double dailyFetchedAt: 0
  property string bestTrade: ""
  property var marketSignal: null
  // { note, ok } for the last copied recommendation, matched by its text.
  property var copyFeedback: null
  readonly property bool playing: runeliteRunning && (Model.isLoggedIn(game) || !!liveContext || !!liveVitals)
  readonly property var currentVitals: !playing ? null
    : liveContext?.vitals ? liveContext.vitals
    : liveVitalsPort ? liveVitals : (snapshotVitalsFresh ? snapshot : null)
  readonly property string vitals: strings.t("status.vitals").arg(points(currentVitals?.hp)).arg(points(currentVitals?.prayer))
  readonly property string timerSummary: !snapshot || !route.rows.length ? strings.t("status.herbsUnavailable")
    : route.needsCheck ? strings.t("status.herbsCheck")
    : Status.routeReady(route) ? strings.t("status.herbsReady") : strings.t("status.herbsGrowing").arg(minutes(route.eta))
  readonly property string summary: currentVitals
    ? strings.t("status.summary").replace("%1", timerSummary).replace("%2", vitals) : timerSummary

  property var service: null
  readonly property var mouseState: service?.mouseState ?? null
  readonly property var mouseProfile: mouseState ? mouseState.profiles[mouseState.selected] : null
  readonly property string mouseName: mouseProfile ? strings.t("mouse." + mouseProfile.name) : strings.t("status.unavailable")
  readonly property string mouseSummary: !mouseProfile || mouseProfile.name === "off" ? mouseName
    : strings.t("mouse.pair").arg(mouseName).arg(mouseProfile.mouse4).arg(mouseProfile.mouse5)
  readonly property bool canLookUpService: !!bar && !!bar.shell && typeof bar.shell.serviceFor === "function"
  readonly property string companionPath: Status.livePath(Quickshell.env("XDG_RUNTIME_DIR") || "", game ? game.pid : 0)
  readonly property var liveContext: companionFile.sample && now - companionFile.sample.tickTs <= Status.LIVE_MAX_AGE
    ? companionFile.sample : null
  readonly property var pillState: Status.pillState({
    now: liveContext ? Math.max(now, liveContext.tickTs) : now,
    running: playing, snapshot: snapshot, vitals: currentVitals,
    notices: service?.noticesSinceFocus ?? null, live: liveContext, route: route, market: marketSignal,
    dailies: trackedDailies
  })
  readonly property var context: pillState.details
  readonly property string activityLabel: context.activity ? strings.t("activity." + context.activity) : ""
  property string tab: "player"
  // Profit forecast choices last for the session.
  property int profitRuns: 3
  property int profitBatches: 3
  readonly property real alertBorder: Math.max(1.5, Style.spaceReal(1.5))
  readonly property var toneStyles: ({
    danger: { fill: Util.alpha(Commons.Color.urgent, 0.34), border: Util.alpha(Commons.Color.urgent, 1),
      borderWidth: alertBorder, aura: Commons.Color.urgent, auraOpacity: 1 },
    combat: { fill: Util.alpha(Commons.Color.urgent, 0.16), border: Util.alpha(Commons.Color.urgent, 0.85),
      borderWidth: alertBorder, aura: Commons.Color.urgent, auraOpacity: 0.7 },
    idle: { fill: Util.alpha(Commons.Color.warning, 0.18), border: Util.alpha(Commons.Color.warning, 0.95),
      borderWidth: alertBorder, aura: Commons.Color.warning, auraOpacity: 1 },
    hot: { fill: Util.alpha(Commons.Color.warning, 0.26), border: Util.alpha(Commons.Color.warning, 0.6),
      borderWidth: 1, aura: Commons.Color.warning, auraOpacity: 0.35 },
    "": { fill: Util.alpha(button.foreground, 0.10), border: Util.alpha(button.foreground, 0.22),
      borderWidth: 1, aura: "transparent", auraOpacity: 0 },
    quiet: { fill: "transparent", border: "transparent",
      borderWidth: 1, aura: "transparent", auraOpacity: 0 }
  })
  readonly property var kindIcons: ({
    absorption: "󰞀", doses: "󰂓", surge: "󱐋", hp: "󰋑", prayer: "󰕹", idle: "󰏦",
    logout: "󰍃", herbs: "󰹦", market: "󰆼", dailies: "󰃯"
  })
  readonly property var kindColors: ({
    absorption: "#9cbfff", doses: "#c9abff", surge: "#ffce70", hp: "#ff899d", prayer: "#9edffb",
    idle: "#f2c785", logout: "#ff96ab", herbs: "#adde82", market: "#ffd184", dailies: "#b8a4ff"
  })
  readonly property var accountColors: ({
    offline: Util.alpha(button.foreground, 0.55), online: Util.alpha(button.foreground, 0.55),
    active: "#adde82", idle: Commons.Color.warning, combat: Commons.Color.urgent
  })

  onMarketTradesChanged: {
    var top = marketTrades.trades[0]
    if (!top) return
    if (top.seed !== bestTrade && !popupOpen) marketSignal = { total: top.total, at: Date.now() }
    bestTrade = top.seed
  }

  onCompanionPathChanged: resetVitals()
  onSnapshotPathChanged: snapshot = null
  onPopupOpenChanged: {
    if (!popupOpen) return
    now = Date.now()
    var first = pillState.readings.length ? pillState.readings[0].kind : ""
    tab = first === "market" ? "saplings"
      : first === "herbs" || first === "dailies" || !runeliteRunning ? "timers" : "player"
    refreshMarket()
  }
  onLiveVitalsPortChanged: resetVitals()

  function resetVitals() {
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

  function updateClock() {
    now = Date.now()
    if (marketSignal && now - marketSignal.at >= Status.MARKET_SHOWN) marketSignal = null
  }

  function refreshStatus() {
    updateClock()
    if (snapshotPath) snapshotFile.reload()
    if (companionPath) companionFile.reread()
    clearVitalsRequest()
    if (runeliteRunning && liveVitalsPort > 0 && !liveContext?.vitals) fetchLiveVitals()
    Hyprland.refreshToplevels()
    refreshMarket()
  }

  onTabChanged: {
    if (popupOpen && tab === "farming") refreshMarket()
  }

  function refreshMarket() {
    var requestedAt = Date.now()
    if (popupOpen && tab === "farming" && dailyPrices?.start !== Market.dailyStart(requestedAt)
        && Market.shouldFetch(dailyFetchedAt, dailyFetch.running, requestedAt)) {
      dailyFetchedAt = requestedAt
      dailyFetch.command = Market.dailyCommand(requestedAt)
      dailyFetch.running = true
    }
    if (!Market.shouldFetch(marketFetchedAt, marketFetch.running, requestedAt)) return
    marketFetchedAt = requestedAt
    marketFetch.command = Market.fetchCommand(requestedAt)
    marketFetch.running = true
  }

  // Focus the last played RuneLite, else the open Bolt launcher, else start Bolt.
  function openGame() {
    var target = game || Model.pickLauncher(hyprClients)
    var command = Model.focusCommand(target ? target.address : "")
    if (command) Hyprland.dispatch(command)
    else Quickshell.execDetached(["bolt"])
  }

  function gp(value) {
    return value.toLocaleString(Qt.locale(I18n.formatLocale), "f", 0)
  }

  function copyNote(note) {
    if (noteCopy.running) return
    copyFeedback = null
    noteCopy.note = note
    noteCopy.command = ["wl-copy", "--", note]
    noteCopy.running = true
  }

  function finishCopy(ok) {
    copyFeedback = { note: noteCopy.note, ok: ok }
    copyFeedbackExpiry.restart()
  }

  function copyLabel(note, label) {
    if (copyFeedback?.note !== note) return label
    return strings.t(copyFeedback.ok ? "market.copied" : "market.copyFailed")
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

  function duration(ms) {
    var total = Math.ceil(ms / 60000)
    return strings.t("status.duration").arg(I18n.formatNumber(Math.floor(total / 60))).arg(I18n.formatNumber(total % 60))
  }

  function priceText(value) {
    return value === null ? strings.t("profit.unpriced") : gp(value)
  }

  function patchStatus(patch) {
    if (patch.state === "growing") return strings.t("status.patch.growing").arg(minutes(patch.eta))
    return strings.t("status.patch." + patch.state)
  }

  Translations { id: strings; directory: Qt.resolvedUrl("i18n") }

  WatchedFile {
    id: companionFile
    path: root.companionPath
    readonly property var sample: Status.parseLiveContext(text, Date.now())
    onSampleChanged: { if (sample) Qt.callLater(root.updateClock) }
  }

  Timer {
    interval: 2500
    repeat: true
    running: root.companionPath !== "" && !root.liveContext
    onTriggered: companionFile.reread()
  }

  Timer {
    interval: 1000
    repeat: true
    triggeredOnStart: true
    running: !root.service && root.canLookUpService
    onTriggered: root.service = root.bar.shell.serviceFor(root.moduleName)
  }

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
    running: root.popupOpen || root.runeliteRunning || root.route.eta > 0 || root.marketSignal !== null
    onTriggered: {
      root.updateClock()
      // Market.shouldFetch limits this to one request a minute.
      if (root.popupOpen) root.refreshMarket()
    }
  }

  Timer {
    running: !!root.context.dailies && !root.context.dailies.stale
    interval: root.context.dailies?.resetIn ?? Status.DAY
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
    running: root.liveVitalsPort > 0 && root.runeliteRunning && !root.liveContext?.vitals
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

  Process {
    id: dailyFetch
    stdout: StdioCollector {
      waitForEnd: true
      onStreamFinished: {
        root.now = Date.now()
        root.dailyPrices = Market.parseDaily(text)
      }
    }
  }

  Process {
    id: noteCopy
    property string note: ""
    property bool started: false
    onStarted: started = true
    onExited: function(exitCode, exitStatus) { root.finishCopy(exitCode === 0 && exitStatus === 0) }
    // A missing wl-copy never starts, so it never exits either.
    onRunningChanged: {
      if (running) return
      if (!started) root.finishCopy(false)
      started = false
    }
  }

  Timer {
    id: copyFeedbackExpiry
    interval: 2000
    onTriggered: root.copyFeedback = null
  }

  Timer {
    id: vitalsTimeout
    interval: 750
    onTriggered: {
      root.clearVitalsRequest()
      root.liveVitals = null
    }
  }

  Timer { id: mouseFeedback; interval: 1200 }

  WidgetButton {
    id: button
    property int wheelRemainder: 0
    anchors.fill: parent
    bar: root.bar
    labelVisible: false
    hasVisualContent: true
    fixedWidth: button.vertical ? button.barSize : pill.implicitWidth + 2 * button.scaledHorizontalMargin
    fixedHeight: button.vertical ? pill.implicitWidth + 2 * button.scaledHorizontalMargin : button.barSize
    tooltipText: strings.t("status.tooltip").replace("%1", root.activityLabel || strings.t("account." + root.pillState.account))
      .replace("%2", root.summary).replace("%3", root.mouseSummary)
    onTooltipTextChanged: if (bar && tooltipHovered && !root.popupOpen) bar.showTooltip(button, tooltipText)
    onWheelMoved: function(delta) {
      if (!root.mouseState) return
      var wheel = Util.wheelSteps(wheelRemainder, delta)
      wheelRemainder = wheel.remainder
      if (!wheel.steps) return
      root.service.cycleMouse(-wheel.steps)
      mouseFeedback.restart()
    }
    onPressed: function(mouseButton) {
      if (mouseButton === Qt.LeftButton) root.popupOpen = !root.popupOpen
      else if (mouseButton === Qt.MiddleButton) root.openGame()
      else if (mouseButton === Qt.RightButton) root.refreshStatus()
    }

    // The aura is a blurred ring sized to the pill, so it glows around the
    // pill without tinting its translucent fill or blurring its readings.
    Rectangle {
      id: auraSource
      anchors.centerIn: parent
      width: pill.width
      height: pill.height
      radius: pill.radius
      color: "transparent"
      border.width: Style.spaceReal(3)
      border.color: pill.style.aura
      visible: false
      layer.enabled: true

      Behavior on border.color { ColorAnimation { duration: Style.duration(200) } }
    }

    MultiEffect {
      source: auraSource
      anchors.fill: auraSource
      rotation: pill.rotation
      scale: pill.scale
      autoPaddingEnabled: true
      blurEnabled: true
      blurMax: 12
      blur: 1
      opacity: pill.style.auraOpacity
      visible: opacity > 0
      Behavior on opacity { NumberAnimation { duration: Style.duration(200) } }
    }

    Rectangle {
      id: pill
      readonly property var style: root.toneStyles[root.pillState.tone]
      anchors.centerIn: parent
      implicitWidth: readings.implicitWidth + 2 * Style.space(8)
      implicitHeight: readings.implicitHeight + Style.space(2)
      radius: height / 2
      clip: true
      color: style.fill
      border.color: style.border
      border.width: style.borderWidth
      rotation: button.vertical ? -90 : 0
      scale: button.pressScale

      Behavior on implicitWidth { NumberAnimation { duration: Style.duration(220); easing.type: Easing.OutCubic } }
      Behavior on color { ColorAnimation { duration: Style.duration(200) } }
      Behavior on border.color { ColorAnimation { duration: Style.duration(200) } }

      Row {
        id: readings
        anchors.centerIn: parent
        spacing: Style.space(9)

        Rectangle {
          readonly property color tint: root.accountColors[root.pillState.account]
          anchors.verticalCenter: parent.verticalCenter
          width: Style.space(8)
          height: width
          radius: width / 2
          color: root.pillState.account === "offline" ? "transparent" : tint
          border.width: Style.spaceReal(1.5)
          border.color: tint

          Behavior on color { ColorAnimation { duration: Style.duration(200) } }
          Behavior on border.color { ColorAnimation { duration: Style.duration(200) } }
        }

        Reading {
          visible: mouseFeedback.running
          anchors.verticalCenter: parent.verticalCenter
          text: root.service?.mouseWriteFailed ? strings.t("mouse.saveFailed") : root.mouseName
          color: button.foreground
        }

        Repeater {
          model: root.pillState.readings.length

          Row {
            required property int index
            readonly property var modelData: root.pillState.readings[index]
            spacing: Style.space(4)

            Item {
              id: badge
              readonly property real ring: modelData.progress !== undefined ? 1 : 0
              anchors.verticalCenter: parent.verticalCenter
              width: ring ? height : icon.implicitWidth
              height: icon.implicitHeight * (1 + 0.25 * ring)

              Rectangle {
                visible: badge.ring > 0
                anchors.fill: parent
                radius: width / 2
                color: "transparent"
                border.width: Style.space(2)
                border.color: Util.alpha(root.kindColors[modelData.kind], 0.25)
              }

              Shape {
                visible: badge.ring > 0
                anchors.fill: parent
                preferredRendererType: Shape.CurveRenderer

                ShapePath {
                  strokeWidth: Style.space(2)
                  strokeColor: root.kindColors[modelData.kind]
                  fillColor: "transparent"
                  capStyle: ShapePath.RoundCap
                  PathAngleArc {
                    centerX: badge.width / 2
                    centerY: badge.height / 2
                    radiusX: (badge.width - Style.space(2)) / 2
                    radiusY: radiusX
                    startAngle: -90
                    sweepAngle: 360 * (modelData.progress ?? 0)
                    Behavior on sweepAngle { NumberAnimation { duration: Style.duration(200); easing.type: Easing.OutCubic } }
                  }
                }
              }

              Reading {
                id: icon
                anchors.centerIn: parent
                text: root.kindIcons[modelData.kind]
                color: root.kindColors[modelData.kind]
                font.pixelSize: button.fontSize * (1 - 0.25 * badge.ring)
              }
            }

            Reading {
              visible: text !== ""
              anchors.verticalCenter: parent.verticalCenter
              text: modelData.kind === "surge" && parent.index === 0 ? strings.t("pill.surge") : modelData.value
              color: button.foreground
              font.bold: true
              font.features: { "tnum": 1 }
            }
          }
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
    contentWidth: popup.fittedContentWidth(Math.max(Style.space(402) + marketSection.copyWidth,
      tabs.implicitWidth + 2 * popup.padding + Style.space(8),
      farmViews.implicitWidth + farmTools.gap + marketSection.copyWidth + 2 * popup.padding))
    contentHeight: popup.fittedContentHeight(tabs.implicitHeight + body.spacing + Style.space(204)
      + marketSection.headerGrowth)

    Column {
      id: body
      width: parent.width
      spacing: Style.space(10)

      ButtonGroup {
        id: tabs
        anchors.horizontalCenter: parent.horizontalCenter
        focusable: false
        options: [
          { value: "player", label: strings.t("tab.player") },
          { value: "timers", label: strings.t("tab.timers") },
          { value: "farming", label: strings.t("tab.farming") },
          { value: "saplings", label: strings.t("tab.saplings") },
          { value: "mouse", label: strings.t("tab.mouse").arg(root.mouseName) }
        ]
        value: root.tab
        onChanged: function(value) { root.tab = value }
      }

      Item {
        id: farmTools
        width: parent.width
        visible: root.tab === "farming"
        readonly property real gap: Style.space(8)
        // A popup narrowed to fit the screen moves the copy button below the views.
        readonly property bool stacked: copyGuide.visible && farmViews.implicitWidth + gap + copyGuide.width > width
        implicitHeight: stacked ? farmViews.implicitHeight + gap + copyGuide.implicitHeight
          : Math.max(farmViews.implicitHeight, copyGuide.implicitHeight)

        ButtonGroup {
          id: farmViews
          readonly property bool guide: value === "route" || value === "inventory"
          y: farmTools.stacked ? 0 : (farmTools.height - height) / 2
          focusable: false
          options: [
            { value: "crops", label: strings.t("farm.crops") },
            { value: "route", label: strings.t("farm.route") },
            { value: "inventory", label: strings.t("farm.inventory") },
            { value: "profit", label: strings.t("farm.profit") }
          ]
          value: "crops"
          onChanged: function(value) { farmViews.value = value }
          onValueChanged: {
            scroll.cancelFlick()
            scroll.contentY = 0
          }
        }

        NotesButton {
          id: copyGuide
          anchors.right: parent.right
          y: farmTools.stacked ? farmViews.implicitHeight + farmTools.gap : (farmTools.height - height) / 2
          visible: farmViews.guide
          width: marketSection.copyWidth
          text: root.copyLabel(guide.note, strings.t("market.copy"))
          onClicked: root.copyNote(guide.note)
        }
      }

      // A resized Wayland popup can keep painting the previous tab.
      Flickable {
        id: scroll
        width: parent.width
        height: popup.contentHeight - popup.verticalContentInset - tabs.height - body.spacing
          - (farmTools.visible ? farmTools.height + body.spacing : 0)
        contentWidth: width
        contentHeight: root.tab === "player" ? playerTab.implicitHeight
          : root.tab === "mouse" ? mouseTab.implicitHeight
          : root.tab === "timers" ? timersTab.implicitHeight
          : root.tab === "saplings" ? marketSection.implicitHeight
          : farmViews.value === "crops" ? farmingTab.implicitHeight
          : farmViews.value === "profit" ? profitTab.implicitHeight : guide.implicitHeight
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        flickableDirection: Flickable.VerticalFlick
        WheelScroll { flickable: scroll }
        Connections {
          target: root
          function onTabChanged() { scroll.contentY = 0 }
          function onPopupOpenChanged() { scroll.contentY = 0 }
        }

        Column {
          id: mouseTab
          width: parent.width
          spacing: Style.space(6)
          visible: root.tab === "mouse"
          readonly property bool editable: !!root.mouseProfile && root.mouseProfile.name !== "off"

          ButtonGroup {
            anchors.horizontalCenter: parent.horizontalCenter
            focusable: false
            options: root.mouseState ? root.mouseState.profiles.map(function(profile, index) {
              return { value: String(index), label: strings.t("mouse." + profile.name) }
            }) : []
            value: String(root.mouseState?.selected ?? "")
            onChanged: value => root.service.selectMouse(Number(value))
          }

          DetailText {
            visible: !mouseTab.editable || !!root.service?.mouseWriteFailed
            horizontalAlignment: Text.AlignHCenter
            text: root.service?.mouseWriteFailed ? strings.t("mouse.saveFailed")
              : strings.t(root.mouseProfile ? "mouse.passThrough" : "mouse.unavailable")
          }

          Item {
            visible: mouseTab.editable
            width: parent.width
            implicitHeight: mouseButtons.implicitHeight

            ButtonGroup {
              id: mouseButtons
              anchors.centerIn: parent
              focusable: false
              options: mouseTab.editable ? [
                { value: "mouse4", label: strings.t("mouse.button4").arg(root.mouseProfile.mouse4) },
                { value: "mouse5", label: strings.t("mouse.button5").arg(root.mouseProfile.mouse5) }
              ] : []
              value: "mouse4"
              onChanged: value => mouseButtons.value = value
            }

            Button {
              anchors.right: parent.right
              anchors.verticalCenter: parent.verticalCenter
              visible: mouseTab.editable && Mouse.modified(root.mouseState)
              text: strings.t("mouse.reset")
              bordered: true
              foreground: Commons.Color.popups.text
              onClicked: root.service.resetMouse()
            }
          }

          Flow {
            id: keyPicker
            width: parent.width
            spacing: Style.space(3)
            Repeater {
              model: root.popupOpen && mouseTab.visible && mouseTab.editable ? Mouse.KEYS : []
              Button {
                required property string modelData
                readonly property int columns: Mouse.SPECIAL_KEYS.indexOf(modelData) >= 0 ? Mouse.SPECIAL_KEYS.length : 12
                width: Math.floor((keyPicker.width + keyPicker.spacing) / columns) - keyPicker.spacing
                horizontalPadding: Style.space(2)
                verticalPadding: Style.space(2)
                bordered: true
                foreground: Commons.Color.popups.text
                text: modelData
                selected: !!root.mouseProfile && root.mouseProfile[mouseButtons.value] === modelData
                onClicked: root.service.assignMouse(mouseButtons.value, modelData)
              }
            }
          }
        }

        Column {
          id: playerTab
          width: parent.width
          spacing: Style.space(4)
          visible: root.tab === "player"

          DetailText {
            visible: root.context.nmz === true
            text: strings.t("player.nmz")
            font.bold: true
          }

          DetailRow {
            visible: !!root.currentVitals?.hp
            kind: "hp"
            label: strings.t("player.hp")
            value: root.points(root.currentVitals?.hp)
          }

          DetailRow {
            visible: !!root.currentVitals?.prayer
            kind: "prayer"
            label: strings.t("player.prayer")
            value: root.points(root.currentVitals?.prayer)
          }

          DetailRow {
            visible: root.context.absorption !== null || root.context.lowAbsorption
            kind: "absorption"
            label: strings.t("player.absorption")
            value: root.context.absorption !== null ? I18n.formatNumber(root.context.absorption)
              : strings.t("player.below").arg(I18n.formatNumber(root.context.threshold))
            valueColor: root.context.lowAbsorption ? root.kindColors.hp : root.kindColors.absorption
          }

          DetailRow {
            visible: root.context.nmz === true && root.context.doses !== null
            kind: "doses"
            label: strings.t("player.doses")
            value: strings.t("player.dosesLeft").arg(I18n.formatNumber(root.context.doses ?? 0))
            valueColor: root.kindColors.doses
          }

          DetailRow {
            visible: root.context.surge
            kind: "surge"
            label: strings.t("player.surge")
            value: strings.t("player.surgeSpawned")
            valueColor: root.kindColors.surge
          }

          DetailRow {
            visible: !!root.activityLabel || (root.context.idleMs !== null && !root.context.combat)
            kind: root.activityLabel ? "herbs" : "idle"
            label: strings.t(root.activityLabel ? "player.activity" : "player.idle")
            value: root.activityLabel || Status.clock(Math.floor((root.context.idleMs ?? 0) / 1000))
          }

          DetailRow {
            visible: root.context.logoutMs !== null
            kind: "logout"
            label: strings.t("player.logout")
            value: Status.clock(Math.ceil((root.context.logoutMs ?? 0) / 1000))
            valueColor: root.context.logoutMs <= Status.LOGOUT_WINDOW ? root.kindColors.hp : Commons.Color.popups.text
          }

          DetailText {
            visible: root.context.nmz === true && !root.context.live
            text: strings.t("player.nmzSnapshot")
            opacity: 0.7
          }

          DetailText {
            visible: !root.currentVitals && !root.liveVitalsPort && root.playing
            text: !root.snapshotPath ? strings.t("status.configure")
              : !root.snapshot ? strings.t("status.waiting")
              : strings.t("status.stale")
          }

          DetailText {
            visible: root.playing && root.liveVitalsPort > 0 && !root.currentVitals
            text: strings.t("status.liveVitalsUnavailable")
          }

          DetailText {
            visible: !root.playing
            text: strings.t(root.runeliteRunning ? "player.loggedOut" : "player.closed")
          }
        }

        Column {
          id: timersTab
          width: parent.width
          spacing: Style.space(4)
          visible: root.tab === "timers"

          DetailText {
            visible: !root.snapshot || !root.herbPatches.length
            text: !root.snapshotPath ? strings.t("status.configure")
              : !root.snapshot ? strings.t("status.waiting") : strings.t("status.configureRoute")
          }

          DetailRow {
            visible: root.route.rows.length > 0
            kind: "herbs"
            label: strings.tn("timers.herbs", root.route.rows.length).arg(I18n.formatNumber(root.route.rows.length))
            value: root.route.needsCheck ? strings.t("status.patch.unknown")
              : Status.routeReady(root.route) ? strings.t("status.patch.ready")
              : strings.t("status.patch.growing").arg(root.minutes(root.route.eta))
            valueColor: Status.routeReady(root.route) ? root.kindColors.herbs : Commons.Color.popups.text
          }

          DetailRow {
            visible: !!root.context.dailies
            kind: "idle"
            label: strings.t("timers.reset")
            value: root.context.dailies ? root.duration(root.context.dailies.resetIn) : ""
          }

          DetailText {
            visible: !!root.context.dailies && root.context.dailies.stale
            text: strings.t("timers.stale")
            opacity: 0.7
          }

          Repeater {
            model: root.popupOpen && root.context.dailies ? root.context.dailies.list : []
            DetailRow {
              required property var modelData
              kind: "dailies"
              label: strings.t("daily." + modelData.key)
              value: modelData.left === null ? strings.t("timers.ready")
                : strings.t("timers.available").arg(I18n.formatNumber(modelData.left))
            }
          }

          DetailText {
            visible: !!root.context.dailies && !root.context.dailies.list.length
            text: strings.t("timers.claimed")
            opacity: 0.7
          }

          Repeater {
            model: root.popupOpen ? root.route.rows : []
            DetailText {
              required property var modelData
              text: strings.t("status.patchRow").arg(modelData.name).arg(root.patchStatus(modelData))
              opacity: 0.7
            }
          }
        }

        Column {
          id: guide
          width: parent.width
          spacing: Style.space(route ? 4 : 6)
          visible: root.tab === "farming" && farmViews.guide
          readonly property bool route: farmViews.value === "route"
          readonly property var keys: route
            ? ["troll", "weiss", "hosidius", "catherby", "falador", "ardougne", "morytania", "fortis",
               "champions", "yanille", "monastery", "aldarin", "seers", "kharid", "guild"]
            : ["seeds", "tools", "teleports", "tablets", "extras", "wear", "first", "repeat", "cloak", "ring"]
          readonly property var rows: visible ? keys.map(function(key, index) {
            var prefix = "farm." + farmViews.value + "." + key
            var label = strings.t(prefix)
            return {
              label: route ? strings.t("farm.step").arg(index + 1).arg(label) : label,
              detail: strings.t(prefix + ".detail")
            }
          }) : []
          readonly property string note: rows.map(function(row) {
            return row.label + " · " + row.detail
          }).join("\n")

          Repeater {
            model: guide.rows
            Row {
              required property var modelData
              width: guide.width
              spacing: Style.space(8)
              DetailText {
                id: label
                width: Math.round(parent.width * (guide.route ? 0.39 : 0.23))
                text: modelData.label
                color: root.kindColors.herbs
                font.bold: true
              }
              DetailText {
                width: parent.width - label.width - parent.spacing
                text: modelData.detail
              }
            }
          }
        }

        Column {
          id: farmingTab
          width: parent.width
          visible: root.tab === "farming" && farmViews.value === "crops"
          spacing: Style.space(1)
          readonly property double minute: Math.floor(root.now / 60000) * 60000
          readonly property var picks: root.popupOpen && visible
            ? Market.rankedCrops(root.marketPrices, root.dailyPrices, root.snapshot?.farmingLevel, minute)
            : ({ state: "unavailable", crops: [] })
          readonly property bool loading: marketFetch.running || dailyFetch.running
          readonly property bool ready: picks.state === "ready"

          DetailText {
            visible: !farmingTab.ready
            text: farmingTab.loading ? strings.t("market.loading")
              : farmingTab.picks.state === "none" ? strings.t("farm.none")
              : strings.t("market." + farmingTab.picks.state)
          }

          DetailText {
            visible: farmingTab.ready && root.snapshot?.farmingLevel !== 99
            text: root.snapshot?.farmingLevel ? strings.t("farm.level").arg(root.snapshot.farmingLevel)
              : strings.t("farm.unknown")
            color: root.kindColors.logout
          }
          FarmRow { visible: farmingTab.ready }
          Repeater {
            model: farmingTab.picks.crops
            FarmRow {
              required property var modelData
              crop: modelData
            }
          }

          Repeater {
            model: farmingTab.picks.skipped || []
            DetailText {
              required property string modelData
              text: strings.t("farm.skip").arg(strings.t("farm." + modelData))
              opacity: 0.8
            }
          }
          DetailText {
            visible: farmingTab.ready
            topPadding: Style.space(3)
            text: strings.t("farm.basis")
            opacity: 0.8
          }
          Repeater {
            model: farmingTab.picks.crops.filter(function(crop) { return crop.setup > 0 })
            DetailText {
              required property var modelData
              topPadding: Style.space(2)
              text: strings.t("farm.setup").arg(modelData.seed).arg(root.gp(modelData.setup)).arg(modelData.grow)
              opacity: 0.8
            }
          }
          DetailText {
            visible: farmingTab.ready
            text: strings.t("farm.rules")
            opacity: 0.75
          }
        }

        Column {
          id: profitTab
          width: parent.width
          visible: root.tab === "farming" && farmViews.value === "profit"
          spacing: Style.space(2)
          readonly property double minute: Math.floor(root.now / 60000) * 60000
          readonly property var forecast: root.popupOpen && visible
            ? Market.dailyProfit(root.marketPrices, root.dailyPrices, root.marketTrades, {
                runs: root.profitRuns, batches: root.profitBatches,
                dailies: Status.profitDailies(root.snapshot, root.trackedDailies)
              }, minute)
            : null
          readonly property bool priced: forecast?.net != null
          readonly property bool partial: forecast?.state === "partial"
          readonly property var saplings: forecast?.saplings ?? null
          readonly property int batchCount: saplings?.lines.length ?? 0
          readonly property bool saplingsPriced: saplings?.state === "trade" || saplings?.state === "none"

          DetailRow {
            kind: "market"
            label: strings.t("profit.estimate")
            value: profitTab.priced ? strings.t("profit.perDay").arg(root.gp(profitTab.forecast.net)) : strings.t("status.unavailable")
            valueColor: profitTab.priced && !profitTab.partial ? root.kindColors.herbs : Commons.Color.popups.text
            strong: true
          }

          DetailText {
            text: !profitTab.priced ? (marketFetch.running || dailyFetch.running ? strings.t("market.loading")
                : strings.t("market." + (profitTab.forecast?.state ?? "unavailable")))
              : profitTab.partial ? strings.t("profit.partial")
                .arg(I18n.formatNumber(profitTab.forecast.priced)).arg(I18n.formatNumber(profitTab.forecast.parts))
              : profitTab.batchCount < root.profitBatches ? strings.t("profit.fewer")
                .arg(I18n.formatNumber(profitTab.batchCount)).arg(I18n.formatNumber(root.profitBatches))
              : strings.t("profit.ready")
            color: profitTab.partial ? root.kindColors.logout : Commons.Color.popups.text
            opacity: profitTab.partial ? 1 : 0.7
          }

          CountPicker {
            topPadding: Style.space(4)
            label: strings.t("profit.runs")
            maximum: 6
            value: root.profitRuns
            onPicked: count => root.profitRuns = count
          }

          CountPicker {
            label: strings.t("profit.batches")
            maximum: Market.TOP_TRADES
            value: root.profitBatches
            onPicked: count => root.profitBatches = count
          }

          DetailRow {
            visible: profitTab.priced
            kind: "herbs"
            label: strings.tn("profit.route", root.profitRuns).arg(I18n.formatNumber(root.profitRuns))
            value: profitTab.priced ? root.gp(profitTab.forecast.route.net * profitTab.forecast.route.runs) : ""
          }
          ValueRow {
            visible: profitTab.priced && root.profitRuns > 1
            label: strings.t("profit.perRun")
            value: profitTab.priced ? root.gp(profitTab.forecast.route.net) : ""
            strong: true
          }
          Repeater {
            model: profitTab.priced && root.profitRuns > 0 ? profitTab.forecast.route.lines : []
            ValueRow {
              required property var modelData
              label: modelData.quantity === null ? strings.t("profit." + modelData.key)
                : strings.t("profit." + modelData.key).arg(I18n.formatNumber(modelData.quantity))
              value: root.priceText(modelData.value)
            }
          }

          DetailRow {
            visible: profitTab.priced
            kind: "dailies"
            label: strings.t("profit.dailies")
            value: profitTab.priced ? root.gp(profitTab.forecast.dailies.net) : ""
          }
          Repeater {
            model: profitTab.priced ? profitTab.forecast.dailies.lines : []
            ValueRow {
              required property var modelData
              label: modelData.count === null ? strings.t("profit.countUnknown").arg(strings.t("daily." + modelData.key))
                : strings.t("profit.count").arg(strings.t("daily." + modelData.key)).arg(I18n.formatNumber(modelData.count))
              value: root.priceText(modelData.value)
            }
          }
          ValueRow {
            visible: profitTab.priced && !profitTab.forecast.dailies.lines.length
            label: strings.t("profit.noDailies")
          }

          DetailRow {
            visible: profitTab.priced
            kind: "market"
            readonly property int batches: profitTab.saplingsPriced ? profitTab.batchCount : root.profitBatches
            label: strings.tn("profit.saplings", batches).arg(I18n.formatNumber(batches))
            value: !profitTab.priced ? "" : profitTab.saplingsPriced || !root.profitBatches
              ? root.gp(profitTab.saplings?.net ?? 0) : root.priceText(null)
          }
          Repeater {
            model: profitTab.saplings?.lines ?? []
            ValueRow {
              required property var modelData
              label: strings.t("profit.batch").arg(modelData.seed).arg(modelData.sapling)
              value: root.gp(modelData.value)
            }
          }
          ValueRow {
            visible: profitTab.priced && root.profitBatches > 0 && !profitTab.saplingsPriced
            label: visible ? strings.t("market." + (profitTab.saplings?.state ?? "unavailable")) : ""
          }

          DetailText {
            visible: profitTab.priced
            topPadding: Style.space(4)
            text: strings.t("profit.basis")
            opacity: 0.75
          }
        }

        Column {
          id: marketSection
          width: parent.width
          spacing: Style.space(2)
          visible: root.tab === "saplings"
          readonly property int rowGap: Style.space(8)
          // Wide enough for every label, so feedback never resizes a button.
          readonly property real copyWidth: Math.max(copyProbe.implicitWidth, copyAllProbe.implicitWidth,
            copiedProbe.implicitWidth, failedProbe.implicitWidth)
          // The header always reserves the button's height, so the popup stays one size.
          readonly property real headerGrowth: Math.max(0, copyAllButton.implicitHeight - marketTitle.implicitHeight)

          Item {
            width: parent.width
            implicitHeight: Math.max(marketTitle.implicitHeight, copyAllButton.implicitHeight)

            DetailText {
              id: marketTitle
              anchors.verticalCenter: parent.verticalCenter
              width: parent.width - marketSection.copyWidth - Style.space(8)
              text: strings.t("market.title")
              opacity: 0.7
            }

            NotesButton {
              id: copyAllButton
              readonly property string note: Market.noteText(strings.t("market.note"), root.marketTrades.trades, root.gp)
              anchors.right: parent.right
              anchors.verticalCenter: parent.verticalCenter
              width: marketSection.copyWidth
              visible: root.marketTrades.trades.length >= 2
              text: root.copyLabel(note, strings.t("market.copyAll"))
              onClicked: root.copyNote(note)
            }
          }

          Repeater {
            model: root.popupOpen ? root.marketTrades.trades : []
            Column {
              required property var modelData
              required property int index
              readonly property string note: Market.noteText(strings.t("market.note"), [modelData], root.gp)
              width: marketSection.width
              topPadding: index ? marketSection.rowGap : 0

              Item {
                width: parent.width
                implicitHeight: Math.max(lines.implicitHeight, copyButton.implicitHeight)

                Column {
                  id: lines
                  anchors.left: parent.left
                  anchors.right: copyButton.left
                  anchors.rightMargin: Style.space(8)
                  anchors.verticalCenter: parent.verticalCenter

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
                    color: root.kindColors.herbs
                  }
                }

                NotesButton {
                  id: copyButton
                  anchors.right: parent.right
                  anchors.verticalCenter: parent.verticalCenter
                  width: marketSection.copyWidth
                  text: root.copyLabel(note, strings.t("market.copy"))
                  onClicked: root.copyNote(note)
                }
              }
            }
          }

          DetailText {
            text: root.marketStatus()
            opacity: 0.7
          }

          Item {
            visible: false
            NotesButton { id: copyProbe; text: strings.t("market.copy") }
            NotesButton { id: copyAllProbe; text: strings.t("market.copyAll") }
            NotesButton { id: copiedProbe; text: strings.t("market.copied") }
            NotesButton { id: failedProbe; text: strings.t("market.copyFailed") }
          }
        }
      }
    }
  }

  component FarmRow: Row {
    property var crop: null
    width: parent.width
    opacity: crop ? 1 : 0.75
    DetailText {
      width: parent.width * 0.20
      text: strings.t(crop ? "farm." + crop.patch : "farm.patch")
    }
    DetailText {
      width: parent.width * 0.28
      font.bold: !!crop
      text: !crop ? strings.t("farm.plant") : crop.setup ? strings.t("farm.once").arg(crop.seed)
        : strings.t("farm.count").arg(crop.seed).arg(crop.count)
    }
    DetailText {
      width: parent.width * 0.10
      horizontalAlignment: Text.AlignRight
      text: crop ? strings.t("farm.minutes").arg(crop.minutes) : strings.t("farm.cycle")
    }
    DetailText {
      width: parent.width * 0.14
      horizontalAlignment: Text.AlignRight
      text: crop ? root.gp(crop.net) : strings.t("farm.net")
      color: crop ? root.kindColors.herbs : Commons.Color.popups.text
    }
    DetailText {
      width: parent.width * 0.13
      horizontalAlignment: Text.AlignRight
      text: crop ? root.gp(crop.rate) : strings.t("farm.rate")
    }
    DetailText {
      width: parent.width * 0.15
      horizontalAlignment: Text.AlignRight
      text: crop ? Status.compact(crop.volume) : strings.t("farm.volume")
    }
  }

  component DetailRow: Item {
    property string kind: ""
    property string label: ""
    property string value: ""
    property color valueColor: Commons.Color.popups.text
    property bool strong: false
    width: parent.width
    implicitHeight: Math.max(rowLabel.implicitHeight, Style.space(26))

    Text {
      id: rowIcon
      anchors.verticalCenter: parent.verticalCenter
      width: Style.space(24)
      text: root.kindIcons[parent.kind]
      color: root.kindColors[parent.kind]
      font.family: Style.font.family
      font.pixelSize: Style.font.body
    }

    Text {
      id: rowLabel
      anchors.left: rowIcon.right
      anchors.right: rowValue.left
      anchors.rightMargin: Style.space(8)
      anchors.verticalCenter: parent.verticalCenter
      elide: Text.ElideRight
      textFormat: Text.PlainText
      text: parent.label
      color: Commons.Color.popups.text
      font.family: Style.font.family
      font.pixelSize: Style.font.body
    }

    Text {
      id: rowValue
      anchors.right: parent.right
      anchors.verticalCenter: parent.verticalCenter
      textFormat: Text.PlainText
      text: parent.value
      color: parent.valueColor
      font.family: Style.font.family
      font.pixelSize: Style.font.body
      font.bold: parent.strong
      font.features: { "tnum": 1 }
    }
  }

  // An indented breakdown line under a DetailRow.
  component ValueRow: Item {
    property string label: ""
    property string value: ""
    property bool strong: false
    width: parent.width
    implicitHeight: Math.max(lineLabel.implicitHeight, lineValue.implicitHeight)

    DetailText {
      id: lineLabel
      width: parent.width - lineValue.implicitWidth - Style.space(8)
      leftPadding: Style.space(24)
      text: parent.label
      font.bold: parent.strong
      opacity: 0.8
    }

    Text {
      id: lineValue
      anchors.right: parent.right
      textFormat: Text.PlainText
      text: parent.value
      color: Commons.Color.popups.text
      font.family: Style.font.family
      font.pixelSize: Style.font.body
      font.bold: parent.strong
      font.features: { "tnum": 1 }
    }
  }

  component CountPicker: Item {
    property string label: ""
    property int maximum: 0
    property int value: 0
    property real topPadding: 0
    signal picked(int count)
    width: parent.width
    implicitHeight: topPadding + Math.max(pickerLabel.implicitHeight, pickerButtons.implicitHeight)

    DetailText {
      id: pickerLabel
      y: parent.topPadding + (parent.height - parent.topPadding - height) / 2
      width: parent.width - pickerButtons.width - Style.space(8)
      text: parent.label
    }

    ButtonGroup {
      id: pickerButtons
      anchors.right: parent.right
      y: parent.topPadding + (parent.height - parent.topPadding - height) / 2
      focusable: false
      options: Array.from({ length: parent.maximum + 1 }, (_, count) => ({ value: String(count), label: I18n.formatNumber(count) }))
      value: String(parent.value)
      onChanged: value => parent.picked(Number(value))
    }
  }

  component NotesButton: Button {
    bordered: true
    focusable: true
    foreground: Commons.Color.popups.text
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
