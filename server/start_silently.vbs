Option Explicit
Dim fso, ws, srvDir, rootDir, nodeExe, jsPath, cmd
Set fso = CreateObject("Scripting.FileSystemObject")
Set ws = CreateObject("WScript.Shell")
srvDir = fso.GetParentFolderName(WScript.ScriptFullName)
rootDir = fso.GetParentFolderName(srvDir)
jsPath = fso.BuildPath(srvDir, "feishu_sync_server.js")
nodeExe = "C:\Program Files\nodejs\node.exe"
If Not fso.FileExists(nodeExe) Then
  nodeExe = "node.exe"
End If
ws.CurrentDirectory = rootDir
cmd = """" & nodeExe & """ """ & jsPath & """"
ws.Run cmd, 0, False
