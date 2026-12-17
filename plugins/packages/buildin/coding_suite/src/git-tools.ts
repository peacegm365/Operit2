/* METADATA
{
  "api_version": "2.0.1",
  "name": "coding_git",
  "enabled_by_default": true,
  "description": "编程套件内置 Git。代码修改必须由实际执行代理提交，作者与会话身份由宿主填写；不自动推送。",
  "tools": [
    { "name": "git_status", "description": "选择工作区中的 Git 仓库，读取原生状态、HEAD、实际代理身份与待提交归属。代码修改前必须调用。", "parameters": [
      { "name": "directory", "type": "string", "required": false, "description": "相对工作区主目录的仓库目录，默认沿用已选目录或 ." }
    ] },
    { "name": "git_diff", "description": "读取当前仓库相对 HEAD 的已跟踪代码差异，不修改索引。", "parameters": [
      { "name": "paths", "type": "array", "required": false, "description": "可选的仓库内相对文件列表" }
    ] },
    { "name": "git_log", "description": "查看最近十次提交与代理身份记录。", "parameters": [] },
    { "name": "git_init", "description": "在选定工作区子目录初始化 Git；已有文件不被覆盖。随后显式提交需要保存的基线。", "parameters": [
      { "name": "directory", "type": "string", "required": false, "description": "工作区内已存在的相对目录，默认 ." }
    ] },
    { "name": "git_commit", "description": "提交明确列出的文件。作者与提交者由宿主实际主/子代理身份生成，正文记录 chatId/parentChatId/participantId。禁止替其他代理提交，不改全局 Git 配置、不推送。", "parameters": [
      { "name": "message", "type": "string", "required": true, "description": "本次修改目的，单行" },
      { "name": "paths", "type": "array", "required": true, "description": "本代理修改的明确相对文件列表，含新建/删除；不得传 . 或目录" }
    ] }
  ]
}
*/
import { nativeGitRequest } from "./git";
export async function git_status(params: { directory?: string }) { return nativeGitRequest("status", params); }
export async function git_diff(params: { paths?: string[] }) { return nativeGitRequest("diff", params); }
export async function git_log() { return nativeGitRequest("log"); }
export async function git_init(params: { directory?: string }) { return nativeGitRequest("init", params); }
export async function git_commit(params: { message: string; paths: string[] }) { return nativeGitRequest("commit", params); }
