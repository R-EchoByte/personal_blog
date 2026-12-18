import { CATEGORY_TABS } from "./softwareCatalog";
import type { UploadFormState } from "./softwareAdminWorkspaceModel";

type Props = { value: UploadFormState; onChange: (value: UploadFormState) => void; appLocked?: boolean };
export function SoftwareResourceFields({ value, onChange, appLocked = false }: Props) {
  function patch(patchValue: Partial<UploadFormState>) { onChange({ ...value, ...patchValue }); }
  return <div className="software-form-grid">
    <label><span>软件名称</span><input disabled={appLocked} required maxLength={80} value={value.name} onChange={event => patch({ name: event.target.value })} /></label>
    <label><span>分类</span><select disabled={appLocked} value={value.category} onChange={event => patch({ category: event.target.value as UploadFormState["category"] })}>{CATEGORY_TABS.filter(item => item !== "全部").map(item => <option key={item}>{item}</option>)}</select></label>
    <label className="is-full"><span>一句话介绍</span><input disabled={appLocked} required maxLength={160} value={value.summary} onChange={event => patch({ summary: event.target.value })} /></label>
    <label><span>版本号（未知可留空）</span><input maxLength={80} value={value.version} placeholder="例如 1.2.0" onChange={event => patch({ version: event.target.value })} /></label>
    <label><span>架构</span><select value={value.architecture} onChange={event => patch({ architecture: event.target.value })}><option value="">未标注</option><option>x64</option><option>ARM64</option><option>x86</option><option>通用</option></select></label>
    <label><span>支持平台（逗号分隔）</span><input required value={value.platforms} placeholder="Windows,Linux,macOS,Web" onChange={event => patch({ platforms: event.target.value })} /></label>
    <label><span>标签（逗号分隔）</span><input disabled={appLocked} value={value.tags} onChange={event => patch({ tags: event.target.value })} /></label>
    <label><span>开发者 / 发布者</span><input disabled={appLocked} maxLength={120} value={value.developer} onChange={event => patch({ developer: event.target.value })} /></label>
    <label><span>授权方式</span><input disabled={appLocked} maxLength={120} value={value.license} placeholder="按软件实际授权填写" onChange={event => patch({ license: event.target.value })} /></label>
    <label className="is-full"><span>软件官网</span><input disabled={appLocked} type="url" maxLength={2000} value={value.homepage_url} placeholder="https://" onChange={event => patch({ homepage_url: event.target.value })} /></label>
    <label className="is-full"><span>软件介绍与系统要求</span><textarea disabled={appLocked} rows={5} maxLength={12000} value={value.description} onChange={event => patch({ description: event.target.value })} /></label>
    <label className="is-full"><span>图标地址</span><input disabled={appLocked} type="url" maxLength={2000} value={value.icon_url} placeholder="https://" onChange={event => patch({ icon_url: event.target.value })} /></label>
    <label className="is-full"><span>软件截图（每行一个 https/http 地址，最多 8 张）</span><textarea disabled={appLocked} rows={3} value={value.screenshots} onChange={event => patch({ screenshots: event.target.value })} /></label>
    <label className="is-full"><span>此版本更新说明</span><textarea rows={3} maxLength={8000} value={value.changelog} onChange={event => patch({ changelog: event.target.value })} /></label>
    <label className="is-full"><span>此安装包说明 / 脚本运行要求</span><textarea rows={3} maxLength={400} value={value.note} onChange={event => patch({ note: event.target.value })} /></label>
    <label className="software-featured-toggle"><input disabled={appLocked} type="checkbox" checked={value.featured} onChange={event => patch({ featured: event.target.checked })} /><span>在商店精选推荐中展示</span></label>
  </div>;
}
