Unicode True
SetCompressor /SOLID lzma
RequestExecutionLevel user
CRCCheck on

!include "MUI2.nsh"
!include "nsDialogs.nsh"
!include "LogicLib.nsh"

Name "Kora Sohbet"
Caption "Kora Sohbet Kurulum Sihirbazı"
OutFile "${OUT_SETUP}"
InstallDir "$LOCALAPPDATA\Kora Sohbet"
InstallDirRegKey HKCU "Software\KoraSohbet" "InstallLocation"

!define MUI_ICON "${BUILD_DIR}\icon.ico"
!define MUI_UNICON "${BUILD_DIR}\icon.ico"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\KoraSohbet.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Kora Sohbet'i şimdi başlat"

Var /GLOBAL OptionsDialog
Var /GLOBAL DesktopCheck
Var /GLOBAL StartMenuCheck
Var /GLOBAL ServerUrlEdit
Var /GLOBAL CreateDesktop
Var /GLOBAL CreateStartMenu
Var /GLOBAL ServerUrlValue

!define MUI_WELCOMEPAGE_TITLE "Kora Sohbet Kurulum Sihirbazı'na Hoş Geldiniz"
!define MUI_WELCOMEPAGE_TEXT "Bu sihirbaz Kora Sohbet masaüstü uygulamasını bilgisayarınıza kuracaktır.$\r$\n$\r$\nSonraki adımda kurulum klasörünü (C:\ veya D:\) ve Masaüstü / Windows Başlat Menüsü kısayol seçeneklerini belirleyebilirsiniz."

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
Page custom OptionsPageCreate OptionsPageLeave
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "Turkish"

Function .onInit
  StrCpy $CreateDesktop "1"
  StrCpy $CreateStartMenu "1"
  StrCpy $ServerUrlValue ""

  IfFileExists "$LOCALAPPDATA\KoraSohbet\server.txt" 0 done_init
  FileOpen $0 "$LOCALAPPDATA\KoraSohbet\server.txt" r
  ${If} $0 != ""
    FileRead $0 $1
    FileClose $0
    ${If} $1 != ""
      StrCpy $ServerUrlValue "$1"
    ${EndIf}
  ${EndIf}
  done_init:
FunctionEnd

Function OptionsPageCreate
  !insertmacro MUI_HEADER_TEXT "Kısayol ve Sunucu Seçenekleri" "Kısayol tercihlerinizi ve bağlanılacak sunucu adresini belirleyin."

  nsDialogs::Create 1018
  Pop $OptionsDialog
  ${If} $OptionsDialog == error
    Abort
  ${EndIf}

  ${NSD_CreateCheckbox} 0 4u 100% 14u "Masaüstüne Kora Sohbet kısayolu oluştur (Ana ekran / Masaüstü)"
  Pop $DesktopCheck
  ${If} $CreateDesktop == "1"
    ${NSD_Check} $DesktopCheck
  ${EndIf}

  ${NSD_CreateCheckbox} 0 24u 100% 14u "Windows Başlat Menüsü'ne kısayol ekle (Ana Menü)"
  Pop $StartMenuCheck
  ${If} $CreateStartMenu == "1"
    ${NSD_Check} $StartMenuCheck
  ${EndIf}

  ${NSD_CreateLabel} 0 48u 100% 18u "Yayınladığınız (Publish) canlı sunucu adresini yapıştırın (boş bırakırsanız ilk açılışta sorulur):"
  Pop $0

  ${NSD_CreateText} 0 68u 100% 14u "$ServerUrlValue"
  Pop $ServerUrlEdit

  ${NSD_CreateLabel} 0 90u 100% 24u "Kurulum konumu: $INSTDIR$\r$\nC:\ veya D:\ seçmek için Geri düğmesine tıklayabilirsiniz."
  Pop $0

  nsDialogs::Show
FunctionEnd

Function OptionsPageLeave
  ${NSD_GetState} $DesktopCheck $0
  ${If} $0 == ${BST_CHECKED}
    StrCpy $CreateDesktop "1"
  ${Else}
    StrCpy $CreateDesktop "0"
  ${EndIf}

  ${NSD_GetState} $StartMenuCheck $1
  ${If} $1 == ${BST_CHECKED}
    StrCpy $CreateStartMenu "1"
  ${Else}
    StrCpy $CreateStartMenu "0"
  ${EndIf}

  ${NSD_GetText} $ServerUrlEdit $ServerUrlValue
FunctionEnd

Section "Kora Sohbet Kurulumu" SecMain
  SectionIn RO
  SetOutPath "$INSTDIR"

  File "${LAUNCHER_EXE}"
  File "${BUILD_DIR}\icon.ico"

  ${If} $ServerUrlValue != ""
    CreateDirectory "$LOCALAPPDATA\KoraSohbet"
    FileOpen $0 "$LOCALAPPDATA\KoraSohbet\server.txt" w
    ${If} $0 != ""
      FileWrite $0 "$ServerUrlValue"
      FileClose $0
    ${EndIf}
    FileOpen $0 "$INSTDIR\server.txt" w
    ${If} $0 != ""
      FileWrite $0 "$ServerUrlValue"
      FileClose $0
    ${EndIf}
  ${Else}
    ; Remove stale server.txt if left empty so launcher prompts for valid URL
    Delete "$LOCALAPPDATA\KoraSohbet\server.txt"
    Delete "$INSTDIR\server.txt"
  ${EndIf}

  WriteUninstaller "$INSTDIR\uninstall.exe"

  WriteRegStr HKCU "Software\KoraSohbet" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\KoraSohbet" "DisplayName" "Kora Sohbet"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\KoraSohbet" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\KoraSohbet" "DisplayIcon" "$INSTDIR\icon.ico"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\KoraSohbet" "Publisher" "Kora Sohbet"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\KoraSohbet" "DisplayVersion" "1.0.0"
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\KoraSohbet" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\KoraSohbet" "NoRepair" 1

  ${If} $CreateDesktop == "1"
    CreateShortCut "$DESKTOP\Kora Sohbet.lnk" "$INSTDIR\KoraSohbet.exe" "" "$INSTDIR\icon.ico" 0 "" "" "Kora Sohbet Masaüstü Uygulaması"
  ${EndIf}

  ${If} $CreateStartMenu == "1"
    CreateDirectory "$SMPROGRAMS\Kora Sohbet"
    CreateShortCut "$SMPROGRAMS\Kora Sohbet\Kora Sohbet.lnk" "$INSTDIR\KoraSohbet.exe" "" "$INSTDIR\icon.ico" 0 "" "" "Kora Sohbet Masaüstü Uygulaması"
    CreateShortCut "$SMPROGRAMS\Kora Sohbet\Sunucu Adresini Değiştir.lnk" "$INSTDIR\KoraSohbet.exe" "/config" "$INSTDIR\icon.ico" 0 "" "" "Kora Sohbet sunucu adresini düzenle"
    CreateShortCut "$SMPROGRAMS\Kora Sohbet\Kora Sohbet'i Kaldır.lnk" "$INSTDIR\uninstall.exe" "" "$INSTDIR\icon.ico" 0 "" "" "Kora Sohbet uygulamasını kaldır"
  ${EndIf}

  System::Call 'Shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'
SectionEnd

Section "Uninstall"
  Delete "$INSTDIR\KoraSohbet.exe"
  Delete "$INSTDIR\icon.ico"
  Delete "$INSTDIR\server.txt"
  Delete "$INSTDIR\uninstall.exe"
  RMDir "$INSTDIR"

  Delete "$DESKTOP\Kora Sohbet.lnk"
  Delete "$SMPROGRAMS\Kora Sohbet\Kora Sohbet.lnk"
  Delete "$SMPROGRAMS\Kora Sohbet\Sunucu Adresini Değiştir.lnk"
  Delete "$SMPROGRAMS\Kora Sohbet\Kora Sohbet'i Kaldır.lnk"
  RMDir "$SMPROGRAMS\Kora Sohbet"

  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\KoraSohbet"
  DeleteRegKey HKCU "Software\KoraSohbet"
  System::Call 'Shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'
SectionEnd
