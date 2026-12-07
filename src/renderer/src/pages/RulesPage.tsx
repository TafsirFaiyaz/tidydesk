import type { JSX } from 'react'
import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Layers,
  Pencil,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2
} from 'lucide-react'
import type { Rule } from '@shared/types'
import { DEFAULT_RULES } from '@shared/defaults'
import { useApp } from '../state'
import { CategoryIcon, COLOR_CHOICES, ICON_CHOICES } from '../icons'
import { Badge, Modal, Toggle } from '../components/ui'
import { extLabel } from '../utils'

export function RulesPage(): JSX.Element {
  const { settings, saveSettings, confirm, toast } = useApp()
  const [draft, setDraft] = useState<Rule | null>(null)
  const [isNew, setIsNew] = useState(false)
  const [extText, setExtText] = useState('')
  const [formError, setFormError] = useState('')

  const duplicates = useMemo(() => {
    const seen = new Map<string, string[]>()
    for (const rule of settings?.rules ?? []) {
      if (!rule.enabled) continue
      for (const ext of rule.extensions) {
        const list = seen.get(ext) ?? []
        list.push(rule.name)
        seen.set(ext, list)
      }
    }
    const map = new Map<string, string[]>()
    for (const [ext, names] of seen) {
      if (names.length > 1) map.set(ext, names)
    }
    return map
  }, [settings?.rules])

  if (!settings) return <div className="page" />

  const enabledCount = settings.rules.filter((rule) => rule.enabled).length
  const totalExtensions = new Set(settings.rules.flatMap((rule) => rule.extensions)).size
  const destinationRoot = settings.folders[0]?.destinationRoot ?? '_Sorted'

  const openEditor = (rule: Rule, fresh = false): void => {
    setDraft({ ...rule, extensions: [...rule.extensions] })
    setIsNew(fresh)
    setExtText(rule.extensions.join(', '))
    setFormError('')
  }

  const openNew = (): void => {
    openEditor(
      {
        id: `custom-${Date.now()}`,
        name: '',
        extensions: [],
        destination: '',
        enabled: true,
        action: 'move',
        color: COLOR_CHOICES[Math.floor(Math.random() * COLOR_CHOICES.length)],
        icon: 'folder',
        description: ''
      },
      true
    )
  }

  const persist = async (rules: Rule[], message: string): Promise<void> => {
    try {
      await saveSettings({ ...settings, rules })
      toast({ title: message, tone: 'success' })
    } catch (error) {
      toast({
        title: 'Could not save rules',
        message: error instanceof Error ? error.message : String(error),
        tone: 'error'
      })
    }
  }

  const toggleRule = (rule: Rule, enabled: boolean): void => {
    void persist(
      settings.rules.map((item) => (item.id === rule.id ? { ...item, enabled } : item)),
      `${rule.name} ${enabled ? 'enabled' : 'disabled'}`
    )
  }

  const moveRule = (ruleId: string, delta: number): void => {
    const index = settings.rules.findIndex((rule) => rule.id === ruleId)
    const next = index + delta
    if (index < 0 || next < 0 || next >= settings.rules.length) return
    const rules = [...settings.rules]
    const [item] = rules.splice(index, 1)
    rules.splice(next, 0, item)
    void persist(rules, 'Rule priority updated')
  }

  const saveDraft = async (): Promise<void> => {
    if (!draft) return
    const extensions = extText
      .split(/[\s,;]+/)
      .map((ext) => ext.trim().toLowerCase().replace(/^\*?\.?/, ''))
      .filter(Boolean)
    if (!draft.name.trim()) {
      setFormError('Give this category a name.')
      return
    }
    if (!draft.destination.trim()) {
      setFormError('Choose a destination folder name.')
      return
    }
    if (extensions.length === 0 && draft.id !== 'other') {
      setFormError('Add at least one file extension. Only the built-in Other rule can be a catch-all.')
      return
    }
    if (/[\\/]{2,}/.test(draft.destination) || draft.destination.includes('..')) {
      setFormError('Destination must be a simple folder name or nested path without "..".')
      return
    }

    const updated: Rule = {
      ...draft,
      name: draft.name.trim(),
      destination: draft.destination.trim(),
      description: draft.description.trim(),
      extensions
    }
    const rules = isNew
      ? [...settings.rules, updated]
      : settings.rules.map((rule) => (rule.id === updated.id ? updated : rule))

    setDraft(null)
    await persist(rules, isNew ? `${updated.name} added` : `${updated.name} updated`)
  }

  const deleteDraft = async (): Promise<void> => {
    if (!draft) return
    const confirmed = await confirm({
      title: `Delete the ${draft.name || 'this'} rule?`,
      message:
        'Files that matched this rule will be left in place unless another enabled rule catches them. No files are moved by deleting a rule. You can restore the defaults later.',
      confirmLabel: 'Delete rule',
      tone: 'danger'
    })
    if (!confirmed) return
    const rules = settings.rules.filter((rule) => rule.id !== draft.id)
    setDraft(null)
    await persist(rules, 'Rule deleted')
  }

  const restoreDefaults = async (): Promise<void> => {
    const confirmed = await confirm({
      title: 'Restore the default rule set?',
      message:
        'Your custom categories will be replaced by the original TidyDesk rules. No files move until you run a preview and apply. Folder settings are kept.',
      confirmLabel: 'Restore defaults',
      tone: 'danger'
    })
    if (!confirmed) return
    await persist(structuredClone(DEFAULT_RULES), 'Default rules restored')
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">
            <Sparkles size={13} /> {enabledCount} active rules · {totalExtensions} extensions
          </p>
          <h1>Your filing cabinet, your rules.</h1>
          <p className="page-sub">
            First enabled rule wins. Rules apply to the next preview — editing them never moves a file.
          </p>
        </div>
        <div className="header-actions">
          <button className="btn btn-ghost" onClick={() => void restoreDefaults()}>
            <RotateCcw size={15} /> Restore defaults
          </button>
          <button className="btn btn-primary" onClick={openNew}>
            <Plus size={16} /> New category
          </button>
        </div>
      </header>

      <div className="rule-banner">
        <span className="rule-banner-icon">
          <ShieldCheck size={18} />
        </span>
        <div>
          <strong>Safe by default</strong>
          <span>
            Temp / Partials, Build Artifacts, Shortcuts and Other are off. Folders, hidden and system files are never
            touched. Rules are evaluated top to bottom.
          </span>
        </div>
        <span className="rule-banner-dest">
          <Layers size={13} /> {destinationRoot}\Category
        </span>
      </div>

      {duplicates.size > 0 ? (
        <div className="callout callout-warn">
          <span className="callout-icon">
            <AlertTriangle size={19} />
          </span>
          <div className="callout-text">
            <strong>{duplicates.size} extension{duplicates.size === 1 ? '' : 's'} matched by more than one rule</strong>
            <span>
              {[...duplicates.entries()]
                .slice(0, 4)
                .map(([ext, names]) => `.${ext} → ${names.join(' / ')}`)
                .join(' · ')}
              {duplicates.size > 4 ? ' · …' : ''}. The rule higher in the list wins — use the arrows to reorder.
            </span>
          </div>
        </div>
      ) : null}

      <div className="rules-grid">
        {settings.rules.map((rule, index) => {
          const hasDuplicate = rule.extensions.some((ext) => duplicates.has(ext))
          return (
            <div className={`rule-card ${rule.enabled ? '' : 'is-off'}`} key={rule.id}>
              <div className="rule-accent" style={{ background: rule.color }} />
              <div className="rule-head">
                <span className="rule-icon" style={{ color: rule.color, background: `${rule.color}16` }}>
                  <CategoryIcon icon={rule.icon} color={rule.color} size={19} />
                </span>
                <div className="rule-title">
                  <div className="rule-title-line">
                    <h3>{rule.name}</h3>
                    <span className="rule-priority">#{index + 1}</span>
                    {rule.action === 'quarantine' ? <Badge tone="amber">quarantine</Badge> : null}
                    {hasDuplicate ? (
                      <span className="rule-warning" title="This extension is matched by another rule too">
                        <AlertTriangle size={13} />
                      </span>
                    ) : null}
                  </div>
                  <p>{rule.description || 'Custom category'}</p>
                </div>
                <Toggle checked={rule.enabled} onChange={(next) => toggleRule(rule, next)} label={`Enable ${rule.name}`} />
              </div>

              <div className="rule-exts">
                {rule.extensions.length === 0 ? (
                  <span className="type-chip ghost">catch-all · unmatched files</span>
                ) : (
                  rule.extensions.slice(0, 9).map((ext) => (
                    <span className="type-chip" key={ext}>
                      {extLabel(ext)}
                    </span>
                  ))
                )}
                {rule.extensions.length > 9 ? (
                  <span className="type-chip ghost">+{rule.extensions.length - 9}</span>
                ) : null}
              </div>

              <div className="rule-foot">
                <span className="rule-dest" title={`${destinationRoot}\\${rule.destination}`}>
                  <ChevronRight size={12} /> {rule.destination}
                </span>
                <div className="rule-actions">
                  <button
                    className="icon-btn tiny"
                    onClick={() => moveRule(rule.id, -1)}
                    disabled={index === 0}
                    title="Higher priority"
                    aria-label={`Move ${rule.name} up`}
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    className="icon-btn tiny"
                    onClick={() => moveRule(rule.id, 1)}
                    disabled={index === settings.rules.length - 1}
                    title="Lower priority"
                    aria-label={`Move ${rule.name} down`}
                  >
                    <ArrowDown size={13} />
                  </button>
                  <button className="btn btn-ghost btn-xs" onClick={() => openEditor(rule)}>
                    <Pencil size={12} /> Edit
                  </button>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      <Modal
        open={draft !== null}
        onClose={() => setDraft(null)}
        title={isNew ? 'New category' : `Edit ${draft?.name || 'category'}`}
        subtitle="Extensions match case-insensitively. No files move until you preview and apply."
        width={620}
        footer={
          <>
            {!isNew ? (
              <button className="btn btn-danger-ghost" onClick={() => void deleteDraft()}>
                <Trash2 size={14} /> Delete
              </button>
            ) : null}
            <span className="modal-footer-spacer" />
            <button className="btn btn-ghost" onClick={() => setDraft(null)}>
              Cancel
            </button>
            <button className="btn btn-primary" onClick={() => void saveDraft()}>
              {isNew ? 'Add category' : 'Save changes'}
            </button>
          </>
        }
      >
        {draft ? (
          <div className="rule-form">
            <div className="form-row two">
              <label className="field">
                <span>Category name</span>
                <input
                  value={draft.name}
                  onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                  placeholder="e.g. Screenshots"
                  autoFocus
                />
              </label>
              <label className="field">
                <span>Destination folder</span>
                <div className="input-prefix">
                  <span>{destinationRoot}\</span>
                  <input
                    value={draft.destination}
                    onChange={(event) => setDraft({ ...draft, destination: event.target.value })}
                    placeholder="Images"
                  />
                </div>
              </label>
            </div>

            <label className="field">
              <span>Description</span>
              <input
                value={draft.description}
                onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                placeholder="A short note about this category"
              />
            </label>

            <label className="field">
              <span>
                Extensions <em>comma or space separated</em>
              </span>
              <textarea
                value={extText}
                onChange={(event) => setExtText(event.target.value)}
                rows={3}
                placeholder="jpg, png, webp, heic"
                spellCheck={false}
              />
            </label>

            <div className="ext-preview">
              {extText
                .split(/[\s,;]+/)
                .map((ext) => ext.trim().toLowerCase().replace(/^\*?\.?/, ''))
                .filter(Boolean)
                .slice(0, 24)
                .map((ext, index) => (
                  <span className="type-chip" key={`${ext}-${index}`}>
                    {extLabel(ext)}
                  </span>
                ))}
              {!extText.trim() && draft.id === 'other' ? (
                <span className="type-chip ghost">Catch-all: matches every unmatched file</span>
              ) : null}
            </div>

            <div className="form-row two">
              <div className="field">
                <span>Action</span>
                <div className="segmented">
                  <button
                    type="button"
                    className={draft.action === 'move' ? 'is-active' : ''}
                    onClick={() => setDraft({ ...draft, action: 'move' })}
                  >
                    Move to category
                  </button>
                  <button
                    type="button"
                    className={draft.action === 'quarantine' ? 'is-active' : ''}
                    onClick={() => setDraft({ ...draft, action: 'quarantine' })}
                  >
                    Quarantine
                  </button>
                </div>
              </div>
              <div className="field inline-field">
                <div>
                  <span>Rule enabled</span>
                  <em>Disabled rules are ignored in previews.</em>
                </div>
                <Toggle
                  checked={draft.enabled}
                  onChange={(next) => setDraft({ ...draft, enabled: next })}
                  label="Enable rule"
                />
              </div>
            </div>

            <div className="field">
              <span>Accent color</span>
              <div className="swatch-row">
                {COLOR_CHOICES.map((color) => (
                  <button
                    key={color}
                    type="button"
                    className={`swatch ${draft.color === color ? 'is-active' : ''}`}
                    style={{ background: color }}
                    onClick={() => setDraft({ ...draft, color })}
                    aria-label={`Use color ${color}`}
                  />
                ))}
              </div>
            </div>

            <div className="field">
              <span>Icon</span>
              <div className="icon-choice-row">
                {ICON_CHOICES.map((icon) => (
                  <button
                    key={icon}
                    type="button"
                    className={`icon-choice ${draft.icon === icon ? 'is-active' : ''}`}
                    onClick={() => setDraft({ ...draft, icon })}
                    aria-label={`Use ${icon} icon`}
                  >
                    <CategoryIcon icon={icon} color={draft.icon === icon ? draft.color : undefined} size={17} />
                  </button>
                ))}
              </div>
            </div>

            {formError ? (
              <p className="form-error">
                <AlertTriangle size={14} /> {formError}
              </p>
            ) : null}

            <p className="fine-print">
              <ShieldCheck size={13} /> Files already in a category folder are ignored. Folders and system files are
              never moved.
            </p>
          </div>
        ) : null}
      </Modal>
    </div>
  )
}
