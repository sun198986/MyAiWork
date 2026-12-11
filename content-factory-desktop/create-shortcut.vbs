Set oWS = WScript.CreateObject("WScript.Shell")
sLinkFile = oWS.SpecialFolders("Desktop") & "\AI内容工厂.lnk"
Set oLink = oWS.CreateShortcut(sLinkFile)
oLink.TargetPath = oWS.CurrentDirectory & "\launch-desktop.bat"
oLink.WorkingDirectory = oWS.CurrentDirectory
oLink.Description = "AI内容工厂 - 热点抓取+智能创作"
oLink.Save
WScript.Echo "桌面快捷方式已创建！"