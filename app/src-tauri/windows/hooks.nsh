; Only the update installed at sign-in is silent and asks for a restart. MemeOver has closed for
; it and nothing shows when the installer gives up, for example because a service with higher
; rights reads the program: open the version still in place.
Function .onInstFailed
  ${If} ${Silent}
    ${GetParameters} $0
    ${GetOptions} $0 "/R" $1
    ${IfNot} ${Errors}
      ${GetOptions} $0 "/ARGS" $1
      nsis_tauri_utils::RunAsUser "$INSTDIR\memeover.exe" "$1"
    ${EndIf}
  ${EndIf}
FunctionEnd
