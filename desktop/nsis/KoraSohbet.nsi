Unicode True
SetCompressor /SOLID lzma
RequestExecutionLevel user
CRCCheck on
AutoCloseWindow true

!include "MUI2.nsh"
!include "nsDialogs.nsh"
!include "LogicLib.nsh"
!include "FileFunc.nsh"
!include "WordFunc.nsh"
!include "x64.nsh"

Name "Kora Sohbet"
Caption "Kora Sohbet — Sunucu Bağlantısı"
OutFile "${OUT_EXE}"
Icon "${BUILD_DIR}\icon.ico"

!define MUI_ICON "${BUILD_DIR}\icon.ico"

Var /GLOBAL KoraUrl
Var /GLOBAL ConfigDialog
Var /GLOBAL UrlInput
Var /GLOBAL BtnLocal
Var /GLOBAL BtnClear
Var /GLOBAL ForceConfig

Page custom ConfigPageCreate ConfigPageLeave
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Turkish"

Function NormalizeUrl
  ${WordReplace} $KoraUrl "$\r" "" "+" $KoraUrl
  ${WordReplace} $KoraUrl "$\n" "" "+" $KoraUrl
  ${WordReplace} $KoraUrl " " "" "+" $KoraUrl
  ${If} $KoraUrl == ""
    Return
  ${EndIf}
  StrCpy $2 $KoraUrl 4
  ${If} $2 != "http"
    StrCpy $KoraUrl "https://$KoraUrl"
  ${EndIf}
FunctionEnd

Function ReadSavedUrl
  StrCpy $KoraUrl ""
  IfFileExists "$LOCALAPPDATA\KoraSohbet\server.txt" 0 check_inst
  FileOpen $0 "$LOCALAPPDATA\KoraSohbet\server.txt" r
  ${If} $0 != ""
    FileRead $0 $KoraUrl
    FileClose $0
    Call NormalizeUrl
  ${EndIf}

  check_inst:
  ${If} $KoraUrl == ""
    IfFileExists "$EXEDIR\server.txt" 0 done_read
    FileOpen $0 "$EXEDIR\server.txt" r
    ${If} $0 != ""
      FileRead $0 $KoraUrl
      FileClose $0
      Call NormalizeUrl
    ${EndIf}
  ${EndIf}
  done_read:
FunctionEnd

Function SaveUrl
  CreateDirectory "$LOCALAPPDATA\KoraSohbet"
  FileOpen $0 "$LOCALAPPDATA\KoraSohbet\server.txt" w
  ${If} $0 != ""
    FileWrite $0 "$KoraUrl"
    FileClose $0
  ${EndIf}
FunctionEnd

Function LaunchKoraApp
  Call NormalizeUrl
  ${If} $KoraUrl == ""
    Return
  ${EndIf}

  CreateDirectory "$LOCALAPPDATA\KoraSohbet\WebProfile"
  StrCpy $1 ""

  ${If} ${FileExists} "$PROGRAMFILES32\Microsoft\Edge\Application\msedge.exe"
    StrCpy $1 "$PROGRAMFILES32\Microsoft\Edge\Application\msedge.exe"
  ${ElseIf} ${FileExists} "$PROGRAMFILES64\Microsoft\Edge\Application\msedge.exe"
    StrCpy $1 "$PROGRAMFILES64\Microsoft\Edge\Application\msedge.exe"
  ${ElseIf} ${FileExists} "$LOCALAPPDATA\Microsoft\Edge\Application\msedge.exe"
    StrCpy $1 "$LOCALAPPDATA\Microsoft\Edge\Application\msedge.exe"
  ${ElseIf} ${FileExists} "$PROGRAMFILES32\Google\Chrome\Application\chrome.exe"
    StrCpy $1 "$PROGRAMFILES32\Google\Chrome\Application\chrome.exe"
  ${ElseIf} ${FileExists} "$PROGRAMFILES64\Google\Chrome\Application\chrome.exe"
    StrCpy $1 "$PROGRAMFILES64\Google\Chrome\Application\chrome.exe"
  ${ElseIf} ${FileExists} "$PROGRAMFILES32\BraveSoftware\Brave-Browser\Application\brave.exe"
    StrCpy $1 "$PROGRAMFILES32\BraveSoftware\Brave-Browser\Application\brave.exe"
  ${EndIf}

  ${If} $1 != ""
    Exec '"$1" --app="$KoraUrl" --user-data-dir="$LOCALAPPDATA\KoraSohbet\WebProfile"'
  ${Else}
    ExecShell "open" "$KoraUrl"
  ${EndIf}
FunctionEnd

Function .onInit
  StrCpy $ForceConfig "0"
  ${GetParameters} $R0
  ${GetOptions} $R0 "/config" $R1
  ${IfNot} ${Errors}
    StrCpy $ForceConfig "1"
  ${EndIf}

  Call ReadSavedUrl

  ${If} $ForceConfig == "0"
  ${AndIf} $KoraUrl != ""
    Call LaunchKoraApp
    Quit
  ${EndIf}
FunctionEnd

Function OnClickPresetLocal
  ${NSD_SetText} $UrlInput "http://localhost:3000"
FunctionEnd

Function OnClickClear
  ${NSD_SetText} $UrlInput "https://"
FunctionEnd

Function ConfigPageCreate
  !insertmacro MUI_HEADER_TEXT "Kora Sohbet — Sunucu Bağlantısı" "Yayınladığınız canlı sunucu adresini veya yerel adresi girin."
  GetDlgItem $0 $HWNDPARENT 1
  SendMessage $0 ${WM_SETTEXT} 0 "STR:Bağlan ve Aç"

  nsDialogs::Create 1018
  Pop $ConfigDialog
  ${If} $ConfigDialog == error
    Abort
  ${EndIf}

  ${NSD_CreateLabel} 0 0 100% 24u "Arkadaşınızla birlikte bağlanmak için AI Studio'da Yayınla (Publish) yaptıktan sonra aldığınız https://... adresini buraya yapıştırın:"
  Pop $0

  ${NSD_CreateText} 0 28u 100% 14u "$KoraUrl"
  Pop $UrlInput

  ${NSD_CreateButton} 0 48u 48% 16u "Yerel Bilgisayar (localhost:3000)"
  Pop $BtnLocal
  ${NSD_OnClick} $BtnLocal OnClickPresetLocal

  ${NSD_CreateButton} 52% 48u 48% 16u "Temizle (https://)"
  Pop $BtnClear
  ${NSD_OnClick} $BtnClear OnClickClear

  ${NSD_CreateLabel} 0 74u 100% 42u "Not: Yayınlanmamış önizleme adresleri 404 (Page not found) hatası verebilir. Uygulamayı Publish ettiğinizde verilen genel linki kullanın. Sonradan Başlat Menüsü'nden değiştirebilirsiniz."
  Pop $0

  nsDialogs::Show
FunctionEnd

Function ConfigPageLeave
  ${NSD_GetText} $UrlInput $KoraUrl
  Call NormalizeUrl
  ${If} $KoraUrl == ""
  ${OrIf} $KoraUrl == "https://"
  ${OrIf} $KoraUrl == "http://"
    MessageBox MB_ICONEXCLAMATION|MB_OK "Lütfen geçerli bir sunucu adresi girin (ör. yayınlanan https://... adresi veya http://localhost:3000)."
    Abort
  ${EndIf}
  Call SaveUrl
FunctionEnd

Section "Launch"
  Call LaunchKoraApp
SectionEnd
