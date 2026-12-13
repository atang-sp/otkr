# 2026-12-04 Mi MIX 2 真机验证（feed 缓存 / 评论计数 / 工具链收敛）

设备：Xiaomi Mi MIX 2（`chiron`，序列号 `5b997230`），调试包 `com.otkr.app.debug`（与线上 `com.otkr.app` 并存，未卸载线上版）。
验证方式：本地 `expo prebuild` + `./gradlew assembleDebug` 安装到真机，Metro 通过 `adb reverse tcp:8081` 提供 dev bundle，用 `uiautomator dump` 读界面、`adb logcat`/Metro 日志读运行时输出。

## 已验证

| 项 | 结果 |
| --- | --- |
| 冷启动 + 恢复登录态 | 通过；抽屉显示 `atang / @atang`，说明 `AccountNavigation` 的 profile/admin 改变后仍能取到账号 |
| Feed 界面（为你推荐 / 关注中 / 标签 chip） | 通过；`#otk`/`#firstpost`/`#spanking` 由 `useQuery('trending:tags')` 加载 |
| For You 空态 | `未找到帖子。`——线上 v0.16.8 包在同一账号下表现**相同**，属既有数据状态，不是本次改动引入 |
| 发现（GPS 卡片、跳过/查看主页/提问/私信/关注） | 通过；`discoverProfiles` + 定位授权流程正常 |
| 主页列表（我自己的帖子） | 通过；`presentPosts` 用真实数据跑通，评论数/点赞/收藏渲染正常 |
| 帖子详情（深链 `otkr://post/<id>` 冷启动进入） | 通过；作者、正文、标签、评论数、`暂无评论`、评论输入框均正常，说明改用 session 的 `userId` 后 `loadCommentPage` / `presentPosts` 无回归 |
| 私信 / 提问箱空态 | 通过 |
| 运行时错误 | 无 JS 错误；唯一告警是本地包缺少 `google-services.json` 导致的 `Push registration unavailable`（预期） |

## 未覆盖

- 分页“加载更多”：本账号 For You / Following 均为空，没有触发 `hasMore` 分支。
- 评论发布、点赞等写操作：未做写入生产数据的操作。
- 评论计数 RPC：`20261204000001_post_comment_counts.sql` 尚未应用到生产，因此真机跑的是**回退分支**（逐行统计评论），这正是需要先验证的兼容路径。

## 观察（非本次改动引入）

- 冷启动时出现过一次原生崩溃：`SIGSEGV`，线程 `mqt_v_js`，栈在 `facebook::react::MountingCoordinator::pullTransaction`（Fabric 挂载层）。同一构建随后反复冷启动均正常，判断为 dev/新架构在该机型上的偶发问题，与本次纯 JS 改动无直接关系，建议单独跟进。
- 抽屉（drawer）在导航后仍保留可点击的离屏节点，`uiautomator` 里一直能读到 `关闭导航菜单` 等条目，做自动化时要先按 BACK 关闭抽屉再操作下层页面。
