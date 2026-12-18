; The default installer keeps a copy of itself (about 240 MB) for differential updates and leaves it
; behind when the game is uninstalled. StockChess downloads each update in full and checks it against
; the owner's signature, so the copy is removed at once. The folder name follows the package name, so
; test builds with another name never touch the real game's files.
!macro removeUpdaterCache
  Delete "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}"
  RMDir "$LOCALAPPDATA\${APP_PACKAGE_NAME}-updater\pending"
  RMDir "$LOCALAPPDATA\${APP_PACKAGE_NAME}-updater"
!macroend

!macro customInstall
  !insertmacro removeUpdaterCache
!macroend

!macro customUnInstall
  Delete "$LOCALAPPDATA\${APP_PACKAGE_NAME}-updater\installer.exe"
  RMDir /r "$LOCALAPPDATA\${APP_PACKAGE_NAME}-updater"
!macroend
