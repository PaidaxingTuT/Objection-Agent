import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  FileCode2,
  FolderOpen,
  Image as ImageIcon,
  Plus,
  Shield,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  ALLOWED_IMAGE_MIMES,
  ALLOWED_TEXT_EXTENSIONS,
  BADGE_EVIDENCE_ID,
  MAX_IMAGE_FILE_BYTES,
  MAX_TEXT_FILE_BYTES,
  TEXT_PREVIEW_SLICE_LEN,
} from '../config/constants';
import type { EvidenceItem } from '../types/protocol';
import type { LocaleDict } from '../i18n/locales/zh';
import { BADGE_IMG } from '../engine/assetMap';
import { isEvidencePromptInjection } from '../utils/evidenceGuard';

interface EvidenceBagModalProps {
  open: boolean;
  mode: 'pre_trial' | 'in_trial';
  dict: LocaleDict;
  evidenceList: EvidenceItem[];
  onClose: () => void;
  onAddEvidence: (item: EvidenceItem) => void;
  onPresent?: (item: EvidenceItem, statement: string, isNewlyAdded: boolean) => Promise<void>;
}

type ModalTab = 'record' | 'add';
type AddMode = 'text' | 'file' | 'image';

export const EvidenceBagModal: React.FC<EvidenceBagModalProps> = ({
  open,
  mode,
  dict,
  evidenceList,
  onClose,
  onAddEvidence,
  onPresent,
}) => {
  const [modalTab, setModalTab] = useState<ModalTab>('record');
  const [selectedId, setSelectedId] = useState<string>(
    evidenceList[0]?.id ?? BADGE_EVIDENCE_ID
  );
  const [statement, setStatement] = useState('');
  const [addMode, setAddMode] = useState<AddMode>('text');
  const [nameInput, setNameInput] = useState('');
  const [textInput, setTextInput] = useState('');
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageMime, setImageMime] = useState<string>('image/png');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [newlyAddedIds, setNewlyAddedIds] = useState<Set<string>>(new Set());
  const [badgeFailed, setBadgeFailed] = useState(false);

  const textFileRef = useRef<HTMLInputElement | null>(null);
  const imageFileRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const selectedItem =
    evidenceList.find((item) => item.id === selectedId) ?? evidenceList[0] ?? null;

  const resetForm = () => {
    setNameInput('');
    setTextInput('');
    setImagePreview(null);
    setErrorMsg(null);
    if (textFileRef.current) textFileRef.current.value = '';
    if (imageFileRef.current) imageFileRef.current.value = '';
  };

  const handleTextFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (!ALLOWED_TEXT_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
      setErrorMsg(dict.evidence.unsupportedFile);
      return;
    }
    if (file.size > MAX_TEXT_FILE_BYTES) {
      setErrorMsg(dict.evidence.fileTooLarge);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setNameInput((prev) => prev || file.name);
      setTextInput(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleImageFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_IMAGE_MIMES.includes(file.type)) {
      setErrorMsg(dict.evidence.unsupportedFile);
      return;
    }
    if (file.size > MAX_IMAGE_FILE_BYTES) {
      setErrorMsg(dict.evidence.imageTooLarge);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setNameInput((prev) => prev || file.name);
        setImagePreview(reader.result);
        setImageMime(file.type || 'image/png');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCreateEvidence = () => {
    setErrorMsg(null);
    const id = `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    if (addMode === 'image') {
      if (!imagePreview) {
        setErrorMsg(dict.evidence.imageHint);
        return;
      }
      const finalName = nameInput.trim() || dict.evidence.defaultImageName;
      if (isEvidencePromptInjection(finalName)) {
        setErrorMsg(dict.evidence.promptInjectionBlocked);
        return;
      }
      const item: EvidenceItem = {
        id,
        name: finalName,
        kind: 'image',
        content: '',
        image_base64: imagePreview,
        mime_type: imageMime,
      };
      onAddEvidence(item);
      setNewlyAddedIds((prev) => new Set(prev).add(id));
      setSelectedId(id);
      resetForm();
      setModalTab('record');
      return;
    }

    const trimmedText = textInput.trim();
    if (!trimmedText) {
      setErrorMsg(dict.evidence.textPlaceholder);
      return;
    }
    if (new Blob([trimmedText]).size > MAX_TEXT_FILE_BYTES) {
      setErrorMsg(dict.evidence.fileTooLarge);
      return;
    }

    const finalName = nameInput.trim() || dict.evidence.defaultTextName(evidenceList.length);
    if (isEvidencePromptInjection(finalName, trimmedText)) {
      setErrorMsg(dict.evidence.promptInjectionBlocked);
      return;
    }

    const item: EvidenceItem = {
      id,
      name: finalName,
      kind: 'text',
      content: trimmedText,
    };
    onAddEvidence(item);
    setNewlyAddedIds((prev) => new Set(prev).add(id));
    setSelectedId(id);
    resetForm();
    setModalTab('record');
  };

  const handlePresentClick = async () => {
    if (!selectedItem || !onPresent) return;
    const isNew = newlyAddedIds.has(selectedItem.id);
    const msg = statement.trim();
    setStatement('');
    onClose();
    await onPresent(selectedItem, msg, isNew);
    if (isNew) {
      setNewlyAddedIds((prev) => {
        const next = new Set(prev);
        next.delete(selectedItem.id);
        return next;
      });
    }
  };

  const getKindBadgeStyle = (kind: EvidenceItem['kind']) => {
    if (kind === 'badge') return 'bg-amber-600/90 text-amber-50';
    if (kind === 'image') return 'bg-emerald-600/90 text-emerald-50';
    return 'bg-blue-600/90 text-blue-50';
  };

  const getKindLabel = (kind: EvidenceItem['kind']) => {
    if (kind === 'badge') return dict.evidence.kindBadge;
    if (kind === 'image') return dict.evidence.kindImage;
    return dict.evidence.kindText;
  };

  return (
    <div className="font-modern fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-xs">
      {/* 《逆转裁判》经典法庭记录双层金红木边框外壳 */}
      <div className="court-panel-frame flex max-h-[88vh] w-full max-w-[740px] flex-col overflow-hidden rounded-sm bg-[#081329]/98">
        {/* 顶部像素标题栏与标签页切换 */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-amber-400/70 bg-[linear-gradient(180deg,#122449_0%,#081329_100%)] px-4 py-2.5">
          <div className="flex items-center gap-3">
            <h2 className="font-pixel text-sm tracking-wider text-amber-200 sm:text-base">
              {dict.evidence.title}
            </h2>

            {/* 主视图 / 新增证物 标签切换 */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setModalTab('record');
                  setErrorMsg(null);
                }}
                className={`inline-flex items-center gap-1 rounded-sm border px-2.5 py-1 text-xs font-bold transition ${
                  modalTab === 'record'
                    ? 'border-amber-300 bg-blue-700 text-white shadow'
                    : 'border-slate-600 bg-[#0b1830] text-slate-300 hover:border-blue-400'
                }`}
              >
                <FolderOpen className="h-3.5 w-3.5" />
                <span>{dict.evidence.viewListTab}</span>
                <span className="rounded-sm bg-black/35 px-1 text-[10px]">
                  {evidenceList.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setModalTab('add');
                  setErrorMsg(null);
                }}
                className={`inline-flex items-center gap-1 rounded-sm border px-2.5 py-1 text-xs font-bold transition ${
                  modalTab === 'add'
                    ? 'border-amber-300 bg-amber-600 text-white shadow'
                    : 'border-slate-600 bg-[#0b1830] text-slate-300 hover:border-amber-400/70'
                }`}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{dict.evidence.addEvidenceTab}</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-sm border border-slate-600 bg-[#0b1830] p-1 text-slate-300 transition hover:border-amber-400 hover:text-white"
            title={dict.evidence.closeBtn}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 主体内容区 */}
        {modalTab === 'record' ? (
          <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 md:grid-cols-12">
            {/* 左侧：像素证物槽位网格 */}
            <div className="md:col-span-5">
              <div className="grid grid-cols-3 gap-2">
                {evidenceList.map((item) => {
                  const isSelected = selectedItem?.id === item.id;
                  const isNew = newlyAddedIds.has(item.id);
                  const displayName =
                    item.kind === 'badge' ? dict.evidence.badgeName : item.name;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      title={displayName}
                      className={`group relative flex aspect-square flex-col items-center justify-between overflow-hidden rounded-sm border-2 p-1.5 transition ${
                        isSelected
                          ? 'border-amber-300 bg-blue-900/90 shadow-[0_0_14px_rgba(251,191,36,0.55)]'
                          : 'border-blue-500/45 bg-[#050d1e] hover:border-blue-300'
                      }`}
                    >
                      {/* 类型色标与新增徽章 */}
                      <div className="flex w-full items-center justify-between gap-0.5">
                        <span
                          className={`rounded-xs px-1 py-0.2 text-[9px] font-bold leading-tight ${getKindBadgeStyle(item.kind)}`}
                        >
                          {getKindLabel(item.kind)}
                        </span>
                        {isNew && (
                          <span className="rounded-xs bg-emerald-500 px-1 py-0.2 text-[9px] font-bold leading-tight text-slate-950">
                            {dict.evidence.newTag}
                          </span>
                        )}
                      </div>

                      {/* 槽位缩略图 */}
                      <div className="flex flex-1 items-center justify-center overflow-hidden py-1">
                        {item.kind === 'badge' ? (
                          !badgeFailed ? (
                            <img
                              src={BADGE_IMG}
                              alt={displayName}
                              onError={() => setBadgeFailed(true)}
                              className="pixelated h-10 w-10 object-contain"
                              draggable={false}
                            />
                          ) : (
                            <Shield className="h-7 w-7 text-amber-400" />
                          )
                        ) : item.kind === 'image' && item.image_base64 ? (
                          <img
                            src={item.image_base64}
                            alt={displayName}
                            className="h-full max-h-11 w-full rounded-xs object-cover"
                            draggable={false}
                          />
                        ) : (
                          <FileCode2 className="h-7 w-7 text-blue-300" />
                        )}
                      </div>

                      {/* 底部名称 */}
                      <span className="w-full truncate text-center text-[10px] font-semibold text-blue-100">
                        {displayName}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 右侧：证物检视面板与出示操作 */}
            <div className="flex flex-col md:col-span-7">
              {selectedItem ? (
                <div className="flex flex-1 flex-col justify-between rounded-sm border-2 border-blue-400/55 bg-[#050d1e] p-3.5 shadow-[inset_0_2px_10px_rgba(0,0,0,0.8)]">
                  <div>
                    {/* 检视标题条 */}
                    <div className="mb-3 flex items-center justify-between gap-2 border-b border-amber-400/40 pb-2">
                      <span className="font-pixel truncate text-sm text-amber-200">
                        {selectedItem.kind === 'badge'
                          ? dict.evidence.badgeName
                          : selectedItem.name}
                      </span>
                      <span
                        className={`flex-shrink-0 rounded-sm px-2 py-0.5 text-[10px] font-bold ${getKindBadgeStyle(selectedItem.kind)}`}
                      >
                        {getKindLabel(selectedItem.kind)}
                      </span>
                    </div>

                    {/* 大图 / 徽章图 / 文本详情预览 */}
                    {selectedItem.kind === 'badge' ? (
                      <div className="flex items-center gap-4 rounded-sm border border-blue-500/35 bg-[#0b1830]/90 p-3">
                        <div className="flex h-16 w-16 flex-shrink-0 items-center justify-center rounded-sm border border-amber-400/50 bg-[#050d1e]">
                          {!badgeFailed ? (
                            <img
                              src={BADGE_IMG}
                              alt={dict.evidence.badgeName}
                              onError={() => setBadgeFailed(true)}
                              className="pixelated h-12 w-12 object-contain"
                              draggable={false}
                            />
                          ) : (
                            <Shield className="h-8 w-8 text-amber-400" />
                          )}
                        </div>
                        <p className="text-xs leading-relaxed text-slate-200">
                          {dict.evidence.badgeDesc}
                        </p>
                      </div>
                    ) : selectedItem.kind === 'image' && selectedItem.image_base64 ? (
                      <div className="flex max-h-48 items-center justify-center overflow-hidden rounded-sm border border-blue-500/35 bg-black/75 p-2">
                        <img
                          src={selectedItem.image_base64}
                          alt={selectedItem.name}
                          className="max-h-44 object-contain"
                        />
                      </div>
                    ) : (
                      <div className="max-h-44 overflow-y-auto whitespace-pre-wrap rounded-sm border border-blue-500/35 bg-[#081329] p-3 text-xs leading-relaxed text-slate-200">
                        {selectedItem.content}
                      </div>
                    )}
                  </div>

                  {/* 庭审挂起态：附带说明与立体触控键「看招！」 */}
                  {mode === 'in_trial' && onPresent && (
                    <div className="mt-4 space-y-2 border-t border-blue-500/35 pt-3">
                      <input
                        type="text"
                        value={statement}
                        onChange={(e) => setStatement(e.target.value)}
                        placeholder={dict.evidence.presentStatementPlaceholder}
                        className="w-full rounded-sm border-2 border-blue-400/55 bg-[#081329] px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handlePresentClick}
                        className="court-nds-btn font-pixel flex w-full items-center justify-center gap-2 rounded-sm border-amber-200 border-b-red-950 bg-gradient-to-b from-amber-500 via-orange-600 to-red-700 px-4 py-2.5 text-sm font-bold tracking-wider text-white"
                      >
                        <Sparkles className="h-4 w-4 text-amber-100" />
                        <span>{dict.evidence.presentBtn}</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-1 items-center justify-center rounded-sm border border-slate-700 bg-[#050d1e] p-6 text-xs text-slate-400">
                  {dict.evidence.emptySelect}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* 清爽「新增证物」面板 */
          <div className="flex-1 overflow-y-auto p-4">
            <div className="mx-auto max-w-xl space-y-3 rounded-sm border-2 border-blue-400/50 bg-[#050d1e] p-4">
              {/* 文本 / 文件 / 图片 三模式紧凑切换 */}
              <div className="grid grid-cols-3 gap-1.5">
                {(['text', 'file', 'image'] as AddMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setAddMode(m);
                      setErrorMsg(null);
                    }}
                    className={`rounded-sm border py-1.5 text-xs font-bold transition ${
                      addMode === m
                        ? 'border-amber-300 bg-blue-700 text-white shadow'
                        : 'border-slate-700 bg-[#0b1830] text-slate-300 hover:border-blue-400'
                    }`}
                  >
                    {m === 'text'
                      ? dict.evidence.tabText
                      : m === 'file'
                        ? dict.evidence.tabFile
                        : dict.evidence.tabImage}
                  </button>
                ))}
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-blue-200">
                  {dict.evidence.nameLabel}
                </label>
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder={dict.evidence.namePlaceholder}
                  className="w-full rounded-sm border-2 border-blue-400/50 bg-[#081329] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                />
              </div>

              {addMode === 'text' && (
                <textarea
                  rows={4}
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  placeholder={dict.evidence.textPlaceholder}
                  className="w-full rounded-sm border-2 border-blue-400/50 bg-[#081329] p-2.5 text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                />
              )}

              {addMode === 'file' && (
                <div className="space-y-2">
                  <label className="flex cursor-pointer flex-col items-center justify-center rounded-sm border-2 border-dashed border-blue-400/55 bg-[#081329] p-5 text-center transition hover:border-amber-400">
                    <Upload className="mb-1.5 h-5 w-5 text-blue-300" />
                    <span className="text-xs text-slate-300">{dict.evidence.fileHint}</span>
                    <input
                      ref={textFileRef}
                      type="file"
                      accept=".txt,.md,.json,.csv,.py,.ts,.js,.html,.yaml,.yml"
                      onChange={handleTextFileUpload}
                      className="hidden"
                    />
                  </label>
                  {textInput && (
                    <div className="max-h-24 overflow-y-auto rounded-sm border border-emerald-500/40 bg-slate-950 p-2 text-[11px] text-emerald-300">
                      {textInput.slice(0, TEXT_PREVIEW_SLICE_LEN)}
                      {textInput.length > TEXT_PREVIEW_SLICE_LEN ? '...' : ''}
                    </div>
                  )}
                </div>
              )}

              {addMode === 'image' && (
                <div className="space-y-2">
                  <label className="flex cursor-pointer flex-col items-center justify-center rounded-sm border-2 border-dashed border-emerald-400/55 bg-[#081329] p-5 text-center transition hover:border-amber-400">
                    <ImageIcon className="mb-1.5 h-5 w-5 text-emerald-300" />
                    <span className="text-xs text-slate-300">{dict.evidence.imageHint}</span>
                    <input
                      ref={imageFileRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleImageFileUpload}
                      className="hidden"
                    />
                  </label>
                  {imagePreview && (
                    <div className="flex justify-center rounded-sm border border-blue-500/35 bg-black/75 p-2">
                      <img
                        src={imagePreview}
                        alt=""
                        className="max-h-32 rounded-xs object-contain"
                      />
                    </div>
                  )}
                </div>
              )}

              {errorMsg && (
                <div className="flex items-start gap-2 rounded-sm border-2 border-rose-500/75 bg-rose-950/90 px-3 py-2 text-xs text-rose-100">
                  <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-rose-400" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <button
                type="button"
                onClick={handleCreateEvidence}
                className="court-nds-btn font-pixel inline-flex w-full items-center justify-center gap-2 rounded-sm border-blue-300/80 border-b-blue-950 bg-gradient-to-b from-blue-600 to-blue-800 px-4 py-2.5 text-sm font-bold text-white"
              >
                <Plus className="h-4 w-4" />
                <span>{dict.evidence.addBtn}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
