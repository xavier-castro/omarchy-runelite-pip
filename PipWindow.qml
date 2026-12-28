import QtQuick
import QtQuick.Effects
import Quickshell
import Quickshell.Hyprland
import Quickshell.Wayland
import qs.Commons
import qs.Ui
import "Model.js" as Model

// The PiP surface: a transparent layer surface over the whole monitor, with the
// card drawn at its rect and an input mask limited to the card, so clicks
// anywhere else reach the windows underneath. The surface never changes while
// the PiP is dragged or resized, and the pointer always reports screen
// coordinates. It stays mapped through the fade-out and capture runs only while
// mapped. Drag it to move, drag the corner handle or scroll to resize; the
// result is reported once, on release.
PanelWindow {
  id: window

  property bool shown: false
  property var toplevel: null
  property var client: null
  property string fallbackTitle: ""
  // The character is idle: the border turns yellow until RuneLite is focused.
  property bool idle: false
  // Saved placement as fractions of the screen ({ x, y, width }), or null.
  property var placement: null
  // Pixel rect while a gesture is under way; it tracks the pointer directly.
  property var live: null
  // A drag past the click threshold is under way.
  property bool gesturing: false
  property string mode: ""
  // The rect and pointer (screen pixels) at press.
  property var start: null
  // The handle's corner is fixed for the length of a resize.
  property var pinnedCorner: null

  signal activated()
  signal placed(var state)

  readonly property bool mapped: shown || card.opacity > 0
  // The real frame size wins once a frame exists: a game can change resolution
  // while hidden. Before that, the size Hyprland last reported.
  readonly property var sourceSize: capture.hasContent && capture.sourceSize.width > 0 && capture.sourceSize.height > 0
    ? [capture.sourceSize.width, capture.sourceSize.height]
    : (client ? client.size : null)
  readonly property real aspect: Model.aspectOf(sourceSize)
  // A gesture's rect is clamped to the current screen each time, so a monitor
  // change mid-drag cannot leave it off screen.
  readonly property var rect: !screen ? { x: 0, y: 0, width: 1, height: 1 }
    : live ? Model.place(live.x, live.y, live.width, screen.width, screen.height, aspect)
    : placement ? Model.fromFractions(placement, screen.width, screen.height, sourceSize)
    : Model.defaultRect(screen.width, screen.height, sourceSize,
        { right: Style.gapsOut + reserved(2), bottom: Style.gapsOut + reserved(3) })
  readonly property var corner: pinnedCorner ? pinnedCorner
    : (screen ? Model.handleCorner(rect, screen.width, screen.height) : { right: false, bottom: false })
  readonly property string appId: client ? String(client.class || client.initialClass || "") : ""
  readonly property string title: client && client.title ? String(client.title) : fallbackTitle
  // RuneLite's window class has no desktop entry of its own, so fall back to the
  // usual launchers (RuneLite package, Bolt flatpak) for an icon.
  readonly property var desktopEntry: DesktopEntries.byId("runelite") || DesktopEntries.byId("net.runelite.RuneLite")
    || DesktopEntries.byId("com.adamcake.Bolt") || (appId ? DesktopEntries.heuristicLookup(appId) : null)
  readonly property string iconSource: desktopEntry && desktopEntry.icon ? Quickshell.iconPath(desktopEntry.icon, true) : ""
  readonly property color idleColor: "#ffd60a"
  readonly property int border: Math.max(idle ? 2 : 1, Style.normalBorderWidth)

  visible: mapped
  color: "transparent"
  anchors { top: true; left: true; right: true; bottom: true }
  mask: Region { item: card }
  exclusionMode: ExclusionMode.Ignore
  WlrLayershell.namespace: "runelite-pip"
  WlrLayershell.layer: WlrLayer.Overlay
  WlrLayershell.keyboardFocus: WlrKeyboardFocus.None

  // Hyprland's struts on this screen ([left, top, right, bottom]), so the PiP
  // clears a bar docked at the bottom or right.
  function reserved(side) {
    var monitors = Hyprland.monitors ? Hyprland.monitors.values : []
    for (var i = 0; i < monitors.length; i++) {
      var ipc = monitors[i] ? monitors[i].lastIpcObject : null
      if (ipc && screen && ipc.name === screen.name && ipc.reserved) return ipc.reserved[side] || 0
    }
    return 0
  }

  function resizeTo(width) {
    var c = corner
    live = Model.resizeRect(rect, width, c.right, c.bottom, screen.width, screen.height, aspect)
  }

  // The surface covers the monitor, so window coordinates are screen pixels.
  function pointer(item, mouse) {
    return item.mapToItem(null, mouse.x, mouse.y)
  }

  function press(item, mouse, kind) {
    wheelDone.stop() // a pending scroll save joins this gesture's save
    var p = pointer(item, mouse)
    start = { rect: rect, x: p.x, y: p.y }
    mode = kind
    pinnedCorner = kind === "resize" ? corner : null
  }

  // Nothing changes until the pointer is 6px from where it went down, so a
  // click stays a click. Everything is measured from the press, not per event.
  function drag(item, mouse) {
    if (!start || !screen) return
    var p = pointer(item, mouse)
    var dx = p.x - start.x
    var dy = p.y - start.y
    if (!gesturing) {
      if (Math.hypot(dx, dy) < 6) return
      gesturing = true
    }
    if (mode === "move") {
      live = Model.moveRect(start.rect, dx, dy, screen.width, screen.height)
    } else {
      var c = pinnedCorner
      var grow = (dx * (c.right ? 1 : -1) + dy * (c.bottom ? 1 : -1) * aspect) / 2
      live = Model.resizeRect(start.rect, start.rect.width + grow, c.right, c.bottom, screen.width, screen.height, aspect)
    }
  }

  // End of a press: true when it was a drag (saved), false when it was a click.
  function release() {
    var dragged = gesturing
    if (dragged || live) finish()
    start = null
    mode = ""
    pinnedCorner = null
    return dragged
  }

  // Report the finished gesture and let the saved placement take over.
  function finish() {
    var shape = live ? rect : null // the clamped rect, as shown
    live = null
    gesturing = false
    if (shape && screen) placed(Model.toFractions(shape, screen.width, screen.height))
  }

  Timer { id: wheelDone; interval: 400; onTriggered: window.finish() }

  // Holds the cursor shape while the pointer is dragging outside the card.
  MouseArea {
    anchors.fill: parent
    visible: window.gesturing
    acceptedButtons: Qt.NoButton
    hoverEnabled: true
    cursorShape: window.mode === "move" ? Qt.SizeAllCursor
      : window.corner.right === window.corner.bottom ? Qt.SizeFDiagCursor : Qt.SizeBDiagCursor
  }

  BorderSurface {
    id: card
    x: window.rect.x
    y: window.rect.y
    width: window.rect.width
    height: window.rect.height
    radius: Style.cornerRadius
    color: Color.background
    borderSpec: Border.flat(window.idle ? window.idleColor : Util.alpha(Color.menu.border, 0.6), window.border)
    opacity: window.shown ? 1 : 0
    scale: window.shown ? 1 : 0.97

    Behavior on opacity {
      NumberAnimation { duration: Style.duration(window.shown ? 180 : 120); easing.type: Easing.OutCubic }
    }
    Behavior on scale {
      NumberAnimation {
        duration: Style.duration(window.shown ? 180 : 120)
        easing.type: Easing.Bezier
        easing.bezierCurve: Style.easeOut
      }
    }

    Item {
      anchors.fill: parent
      anchors.margins: window.border
      layer.enabled: true
      layer.effect: MultiEffect {
        maskEnabled: true
        maskSource: mask
      }

      ScreencopyView {
        id: capture
        anchors.fill: parent
        captureSource: window.mapped && window.toplevel ? window.toplevel.wayland : null
        live: false
        paintCursor: false

        Timer {
          interval: 1000 / 20
          repeat: true
          running: window.mapped && capture.captureSource !== null
          onTriggered: capture.captureFrame()
        }
      }

      Column {
        anchors.centerIn: parent
        width: parent.width - Style.spacing.md * 2
        spacing: Style.spacing.sm
        visible: !capture.hasContent

        Image {
          visible: source !== ""
          anchors.horizontalCenter: parent.horizontalCenter
          width: Math.min(card.width, card.height) * 0.34
          height: width
          source: window.iconSource
          fillMode: Image.PreserveAspectFit
          asynchronous: true
        }

        Text {
          width: parent.width
          text: window.title
          textFormat: Text.PlainText
          color: Color.menu.text
          font.family: Style.font.menuFamily
          font.pixelSize: Style.font.bodySmall
          horizontalAlignment: Text.AlignHCenter
          elide: Text.ElideRight
        }
      }
    }

    Rectangle {
      id: mask
      anchors.fill: parent
      anchors.margins: window.border
      visible: false
      layer.enabled: true
      radius: Math.max(0, Style.cornerRadius - window.border)
      color: "black"
    }

    HoverHandler { id: hover }

    // Press and release in place focuses the game; dragging past a few pixels
    // moves the PiP.
    MouseArea {
      id: body
      anchors.fill: parent
      acceptedButtons: Qt.LeftButton
      cursorShape: window.gesturing ? Qt.SizeAllCursor : Qt.PointingHandCursor
      onPressed: mouse => window.press(body, mouse, "move")
      onPositionChanged: mouse => { if (pressed) window.drag(body, mouse) }
      onReleased: { if (!window.release()) window.activated() }
      onCanceled: window.release()
    }

    // Resize handle on the corner nearest the screen centre.
    Rectangle {
      id: handle
      width: 16
      height: 16
      radius: 4
      x: window.corner.right ? parent.width - width - 4 : 4
      y: window.corner.bottom ? parent.height - height - 4 : 4
      visible: window.shown && (hover.hovered || grip.pressed)
      color: Qt.rgba(0, 0, 0, 0.55)
      border.width: 1
      border.color: Qt.rgba(1, 1, 1, 0.5)

      Rectangle {
        anchors.centerIn: parent
        width: 10
        height: 2
        radius: 1
        color: "white"
        rotation: window.corner.right === window.corner.bottom ? 45 : -45
      }

      MouseArea {
        id: grip
        anchors.fill: parent
        anchors.margins: -4
        acceptedButtons: Qt.LeftButton
        cursorShape: window.corner.right === window.corner.bottom ? Qt.SizeFDiagCursor : Qt.SizeBDiagCursor
        onPressed: mouse => window.press(grip, mouse, "resize")
        onPositionChanged: mouse => { if (pressed) window.drag(grip, mouse) }
        onReleased: { if (!window.release()) window.activated() }
        onCanceled: window.release()
      }
    }

    WheelHandler {
      acceptedDevices: PointerDevice.Mouse | PointerDevice.TouchPad
      onWheel: event => {
        // Not while a button is held: the press owns the surface until release.
        if (!window.screen || window.start || event.angleDelta.y === 0) return
        window.resizeTo(Model.scrollWidth(window.rect.width, event.angleDelta.y))
        wheelDone.restart()
      }
    }
  }
}
