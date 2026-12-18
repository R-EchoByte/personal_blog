import { useState } from "react";
import { SoftwareResourceFields } from "./SoftwareResourceFields";
import { resourceToUploadForm, type UploadFormState } from "./softwareAdminWorkspaceModel";
import type { PublishedResource } from "./types";

type Props = { item: PublishedResource; busy: boolean; onSave: (id: string, value: UploadFormState) => Promise<boolean>; onCancel: () => void };
export function SoftwareResourceEditor({ item, busy, onSave, onCancel }: Props) {
  const [value, setValue] = useState(() => resourceToUploadForm(item));
  return <form className="software-form software-resource-editor" onSubmit={async event => { event.preventDefault(); if (await onSave(item.id, value)) onCancel(); }}>
    <div className="software-form-head"><h3>编辑软件与版本资料</h3><p>名称、介绍、图标、截图与推荐状态会同步到此软件的全部安装包。版本、平台、架构和更新说明只修改当前文件。</p></div>
    <SoftwareResourceFields value={value} onChange={setValue} />
    <div className="software-form-actions"><button className="software-primary-btn" disabled={busy} type="submit">{busy ? "保存中…" : "保存资料"}</button><button className="software-muted-btn" disabled={busy} type="button" onClick={onCancel}>取消</button></div>
  </form>;
}
