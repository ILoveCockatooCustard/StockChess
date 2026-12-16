; The default installer keeps a copy of itself for in-app updates and leaves it behind when
; the game is uninstalled. In-app updates are switched off, so remove the copy at once.
; Remove this from customInstall when UPDATE_INSTALL_ENABLED is turned on.
!macro removeUpdaterCache
  Delete "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}"
  RMDir "$LOCALAPPDATA\stockchess-updater\pending"
  RMDir "$LOCALAPPDATA\stockchess-updater"
!macroend

!macro customInstall
  !insertmacro removeUpdaterCache
!macroend

!macro customUnInstall
  Delete "$LOCALAPPDATA\stockchess-updater\installer.exe"
  RMDir /r "$LOCALAPPDATA\stockchess-updater"
!macroend