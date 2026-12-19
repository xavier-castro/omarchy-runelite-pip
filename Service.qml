import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Io
import qs.Commons as Commons
import "Model.js" as Model

// Shows a live picture-in-picture of your RuneLite client while its
// workspace is out of sight. Nothing to configure: it mounts with the shell,
// stays unmapped without RuneLite, and only captures while the PiP is on screen.
Item {
  id: root

  // Injected by omarchy-shell (the service loader).
  property var shell: null

  readonly property var hyprClients: {
    var list = []
    var values = Hyprland.toplevels ? Hyprland.toplevels.values : []
    for (var i = 0; i < values.length; i++) {
      var ipc = values[i] ? values[i].lastIpcObject : null
      if (ipc && ipc.address) list.push(ipc)
    }
    return list
  }
  readonly property var hyprMonitors: {
    var list = []
    var values = Hyprland.monitors ? Hyprland.monitors.values : []
    for (var i = 0; i < values.length; i++) {
      if (values[i] && values[i].lastIpcObject) list.push(values[i].lastIpcObject)
    }
    return list
  }

  // Where the user left the PiP, as fractions of the screen; null means the
  // bottom-right default. Read once at start and written when a gesture ends.
  property var placement: null
  readonly property string statePath: (Quickshell.env("XDG_STATE_HOME") || Quickshell.env("HOME") + "/.local/state")
    + "/omarchy-runelite-pip/state.json"

  FileView {
    id: store
    path: root.statePath
    printErrors: false
    onLoaded: root.placement = Model.parseState(text())
    onLoadFailed: root.placement = null
  }

  readonly property var game: Model.pickGame(hyprClients)
  readonly property bool wanted: Model.shouldShow(game, hyprMonitors)

  // RuneLite notices (Model.readNotice) received since the client last had
  // focus, read by the bar widget. RuneLite only notifies while unfocused, so
  // focusing it (clicking the PiP does) means the player has seen the game.
  // Logging out or closing RuneLite clears them too.
  property var notices: ({})
  readonly property bool idle: !!notices.idle
  readonly property bool watching: game !== null
  readonly property bool gameFocused: game !== null && game.focusHistoryID === 0
  readonly property bool loggedIn: Model.isLoggedIn(game)
  onGameFocusedChanged: { if (gameFocused) notices = ({}) }
  onLoggedInChanged: { if (!loggedIn) notices = ({}) }
  onWatchingChanged: {
    noticeMonitor.running = watching
    if (!watching) notices = ({})
  }

  // The window keeps the last game while it fades out, after `game` is gone.
  property var lastGame: null
  property var lastToplevel: null
  onGameChanged: {
    if (!game) return
    lastGame = game
    lastToplevel = toplevelFor(game.address)
  }

  // Always the laptop's built-in panel, never the focused (external) monitor.
  // Null when the laptop panel isn't connected, which hides the PiP.
  readonly property string pipMonitor: Model.pipMonitorName(hyprMonitors)
  readonly property var screenForPip: {
    if (!pipMonitor) return null
    var screens = Quickshell.screens || []
    for (var i = 0; i < screens.length; i++) {
      if (screens[i].name === pipMonitor) return screens[i]
    }
    return null
  }

  readonly property var refreshEvents: [
    "openwindow", "closewindow", "movewindow", "movewindowv2", "workspace", "workspacev2",
    "focusedmon", "focusedmonv2", "activespecial", "activespecialv2", "activewindowv2",
    "moveworkspace", "moveworkspacev2", "fullscreen"
  ]

  function toplevelFor(address) {
    var wanted = String(address).replace(/^0x/, "").toLowerCase()
    var values = Hyprland.toplevels ? Hyprland.toplevels.values : []
    for (var i = 0; i < values.length; i++) {
      if (String(values[i].address).replace(/^0x/, "").toLowerCase() === wanted) return values[i]
    }
    return null
  }

  Commons.Translations { id: strings; directory: Qt.resolvedUrl("i18n") }

  PipWindow {
    screen: root.screenForPip
    shown: root.wanted && root.screenForPip !== null
    toplevel: root.lastToplevel
    client: root.lastGame
    fallbackTitle: strings.t("pip.untitled")
    placement: root.placement
    idle: root.idle
    onPlaced: state => {
      root.placement = state
      store.setText(JSON.stringify(state))
    }
    onActivated: {
      var command = Model.focusCommand(root.lastGame ? root.lastGame.address : "")
      if (command) Hyprland.dispatch(command)
    }
  }

  // Quickshell updates window state on most events but not the focus order or
  // special workspaces, so ask again after the compositor settles.
  Connections {
    target: Hyprland
    function onRawEvent(event) {
      if (root.refreshEvents.indexOf(String(event && event.name ? event.name : "").toLowerCase()) !== -1)
        refresh.restart()
    }
  }

  // RuneLite retitles its frame ("RuneLite" -> "RuneLite - <name>") on login,
  // and a title change alone does not always refresh the cached clients, so
  // look again every few seconds.
  Timer {
    interval: 3000
    running: true
    repeat: true
    onTriggered: Hyprland.refreshToplevels()
  }

  // Idle Notifier and the Nightmare Zone plugin speak only through desktop
  // notifications, so listen for those while RuneLite is open. Every
  // notification is read in memory and dropped unless it is one of RuneLite's
  // idle, logout, absorption or Power surge messages.
  Process {
    id: noticeMonitor
    command: ["dbus-monitor", "--session",
      "type='method_call',interface='org.freedesktop.Notifications',member='Notify'"]
    stdout: SplitParser {
      onRead: line => {
        var read = Model.readNotice(noticeParser.feed(line))
        if (read && !root.gameFocused) root.notices = Model.addNotice(root.notices, read, Date.now())
      }
    }
    onExited: respawn.restart()
  }
  property var noticeParser: Model.createNoticeParser()
  Timer {
    id: respawn
    interval: 5000
    onTriggered: noticeMonitor.running = root.watching
  }

  Timer {
    id: refresh
    interval: 100
    onTriggered: {
      Hyprland.refreshToplevels()
      Hyprland.refreshWorkspaces()
      Hyprland.refreshMonitors()
    }
  }

  Component.onCompleted: {
    noticeMonitor.running = watching
    refresh.start()
  }
}
