import QtQuick
import Quickshell
import Quickshell.Io
import qs.Ui
import qs.Commons
import qs.Commons as Commons
import "StatusModel.js" as Status

BarWidget {
  id: root
  moduleName: "xavier-castro.runelite-pip"
  implicitWidth: button.implicitWidth
  implicitHeight: button.implicitHeight

  property bool popupOpen: false
  property var snapshot: null
  property double now: Date.now()

  readonly property var statusSettings: Status.normalizeSettings(settings)
  readonly property string snapshotPath: statusSettings.snapshotPath
  readonly property var route: Status.summarizeRoute(snapshot && snapshot.herbs, statusSettings.herbPatches, now)
  readonly property bool fresh: Status.vitalsAreFresh(snapshot, now)
  readonly property string vitals: strings.t("status.vitals")
    .arg(points(fresh && snapshot.hp)).arg(points(fresh && snapshot.prayer))
  readonly property string summary: strings.t("status.summary").arg(herbSummary()).arg(vitals)

  onSnapshotPathChanged: snapshot = null

  function close() { popupOpen = false }

  function points(value) {
    return value ? strings.t("status.points").arg(I18n.formatNumber(value.current))
      .arg(I18n.formatNumber(value.maximum)) : strings.t("status.unavailable")
  }

  function minutes(eta) {
    return I18n.formatNumber(Math.ceil(eta / 60000))
  }

  function herbSummary() {
    if (!statusSettings.herbPatches.length || !snapshot) return strings.t("status.herbsUnavailable")
    if (route.needsCheck) return strings.t("status.herbsCheck")
    if (route.eta > 0) return strings.t("status.herbsGrowing").arg(minutes(route.eta))
    return strings.t("status.herbsReady")
  }

  function patchStatus(patch) {
    if (patch.state === "growing") return strings.t("status.patch.growing").arg(minutes(patch.eta))
    return strings.t("status.patch." + patch.state)
  }

  function openDetails() {
    popupOpen = !popupOpen
    if (popupOpen && snapshotPath) snapshotFile.reload()
  }

  Translations { id: strings; directory: Qt.resolvedUrl("i18n") }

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
    running: root.fresh || root.route.eta > 0
    onTriggered: root.now = Date.now()
  }

  Timer {
    interval: 5000
    repeat: true
    running: root.snapshotPath !== "" && !root.snapshot
    onTriggered: snapshotFile.reload()
  }

  WidgetButton {
    id: button
    anchors.fill: parent
    bar: root.bar
    text: root.bar && root.bar.vertical ? "󰔛" : root.summary
    tooltipText: root.summary
    onPressed: function(mouseButton) {
      if (mouseButton === Qt.LeftButton) root.openDetails()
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

      DetailText {
        text: root.vitals
        font.bold: true
      }

      DetailText {
        visible: !root.snapshotPath || !root.snapshot || !root.fresh
        text: !root.snapshotPath ? strings.t("status.configure")
          : !root.snapshot ? strings.t("status.waiting")
          : strings.t("status.stale")
      }

      DetailText {
        visible: root.snapshotPath !== ""
        text: !root.statusSettings.herbPatches.length ? strings.t("status.configureRoute") : strings.t("status.estimate")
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

  component DetailText: Text {
    width: parent.width
    wrapMode: Text.Wrap
    textFormat: Text.PlainText
    color: Commons.Color.popups.text
    font.family: Style.font.family
    font.pixelSize: Style.font.body
  }
}
