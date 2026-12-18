import { useState } from "react";
import { SoftwareResourceFields } from "./SoftwareResourceFields";
import { initialUploadForm, resourceToUploadForm, type UploadFormState } from "./softwareAdminWorkspaceModel";
import type { PublishedResource } from "./types";

type Props = {
  uploadForm: UploadFormState; uploadBusy: boolean; publishedResources: PublishedResource[];
  onChange: (nextValue: UploadFormState) => void;
  onUpload: (payload: UploadFormState) => Promise<boolean>;
};
export function SoftwareAdminUploadForm({ uploadForm, uploadBusy, publishedResources, onChange, onUpload }: Props) {
  const [fileInputKey, setFileInputKey] = useState(0);
  const groups = [...new Map(publishedResources.map(item => [item.software_id || item.id, item])).values()];
  return <form className="software-form" onSubmit={async event => {
    event.preventDefault();
    if (await onUpload(uploadForm)) { onChange(initialUploadForm); setFileInputKey(value => value + 1); }
  }}>
    <div className="software-form-head"><h3>发布软件与安装包</h3><p>新建软件，或为已有软件添加另一个版本、系统或架构的安装包。文件校验值会自动生成。</p></div>
    <div className="software-form-grid">
      <label className="is-full"><span>发布到</span><select value={uploadForm.software_id} onChange={event => {
        const item = groups.find(resource => (resource.software_id || resource.id) === event.target.value);
        onChange(item ? { ...resourceToUploadForm(item), version: "", architecture: "", changelog: "", file: null } : initialUploadForm);
      }}><option value="">新建软件</option>{groups.map(item => <option value={item.software_id || item.id} key={item.software_id || item.id}>为 {item.name} 添加版本 / 安装包</option>)}</select></label>
      <label><span>文件类型</span><select value={uploadForm.kind} onChange={event => onChange({ ...uploadForm, kind: event.target.value as "script" | "tool" })}><option value="script">脚本（.sh）</option><option value="tool">软件安装包</option></select></label>
    </div>
    {uploadForm.software_id ? <p>当前为已有软件添加安装包；软件资料沿用原设置，需要修改时请使用右侧的“编辑资料”。</p> : null}
    <SoftwareResourceFields value={uploadForm} onChange={onChange} appLocked={Boolean(uploadForm.software_id)} />
    <div className="software-form-grid"><label className="is-full"><span>本地文件（不同版本请使用不同文件名）</span><input key={`${uploadForm.software_id}:${fileInputKey}`} type="file" required onChange={event => onChange({ ...uploadForm, file: event.target.files?.[0] ?? null })} /></label></div>
    <div className="software-form-actions"><button type="submit" className="software-primary-btn" disabled={uploadBusy}>{uploadBusy ? "上传中…" : "发布到商店"}</button></div>
  </form>;
}
