import { Button, Group, Select, Stack, Text, TextInput } from "@mantine/core"
import { modals } from "@mantine/modals"
import { useRef, useState } from "react"
import { getWorkspace, replaceWorkspace, useWorkspace } from "../models"
import { addPlan, deletePlan, renamePlan } from "../plans"

const PlanNameForm = ({ initialName, onSave }: { initialName: string; onSave: (name: string) => Promise<void> }) => {
  const [name, setName] = useState(initialName)
  const [error, setError] = useState("")
  // A second quick submission must not create a second plan while the first is being saved,
  // or while the dialog closes afterwards. Only a failure allows another attempt.
  const saving = useRef(false)
  const save = async () => {
    if (!name.trim() || saving.current) return
    saving.current = true
    try { await onSave(name.trim()) }
    catch (failure) {
      saving.current = false
      setError(failure instanceof Error ? failure.message : "השינוי לא נשמר. נסו שוב.")
    }
  }
  return (
    <form onSubmit={event => {
      event.preventDefault()
      void save()
    }}>
      <Stack>
        <TextInput label="שם מערכת השעות" value={name} onChange={event => setName(event.currentTarget.value)} data-autofocus />
        {error && <Text role="alert" c="red">{error}</Text>}
        <Group justify="flex-end">
          <Button variant="default" onClick={() => modals.closeAll()}>ביטול</Button>
          <Button type="submit" disabled={!name.trim()}>שמירה</Button>
        </Group>
      </Stack>
    </form>
  )
}

const PlanSelector = () => {
  const workspace = useWorkspace()
  const active = workspace.plans.find(plan => plan.id === workspace.activePlanId)!
  const edit = (action: "create" | "duplicate" | "rename") => {
    modals.open({
      title: action === "create" ? "מערכת שעות חדשה" : action === "duplicate" ? "שכפול מערכת שעות" : "שינוי שם מערכת השעות",
      centered: true,
      children: <PlanNameForm
        initialName={action === "create" ? "" : action === "duplicate" ? `${active.name} — עותק` : active.name}
        onSave={async name => {
          const saved = await replaceWorkspace(() => {
            const latest = getWorkspace()
            if (!latest.plans.some(plan => plan.id === active.id)) return undefined
            return action === "rename" ? renamePlan(latest, active.id, name) : addPlan(latest, name, action === "duplicate", active.id)
          })
          if (!saved) throw new Error("מערכת השעות השתנתה או נמחקה. פתחו מחדש את בחירת המערכות.")
          modals.closeAll()
        }}
      />,
    })
  }
  return (
    <Stack>
      <Select
        id="schedule-selector"
        label="מערכת שעות"
        searchable
        comboboxProps={{ withinPortal: false }}
        value={active.id}
        allowDeselect={false}
        data={workspace.plans.map(plan => ({ value: plan.id, label: plan.name }))}
        onChange={async id => {
          const switched = await replaceWorkspace(() => {
            const latest = getWorkspace()
            return id && latest.plans.some(plan => plan.id === id) ? { ...latest, activePlanId: id } : undefined
          })
          if (switched) modals.closeAll()
        }}
      />
      <Group gap="xs">
        <Button variant="default" size="sm" onClick={() => edit("create")} leftSection={<i className="fa-solid fa-plus" aria-hidden="true" />}>מערכת שעות חדשה</Button>
        <Button variant="default" size="sm" onClick={() => edit("duplicate")} leftSection={<i className="fa-solid fa-copy" aria-hidden="true" />}>שכפול מערכת השעות</Button>
        <Button variant="default" size="sm" onClick={() => edit("rename")} leftSection={<i className="fa-solid fa-pen" aria-hidden="true" />}>שינוי שם</Button>
        <Button variant="light" size="sm" color="red" disabled={workspace.plans.length <= 1} leftSection={<i className="fa-solid fa-trash" aria-hidden="true" />} onClick={() => modals.openConfirmModal({
          title: "מחיקת מערכת שעות",
          centered: true,
          children: <Text>למחוק את ״{active.name}״ ואת בחירות הקורסים שלה בכל הסמסטרים? מערכות השעות האחרות יישמרו.</Text>,
          labels: { confirm: "מחיקת מערכת השעות", cancel: "ביטול" },
          confirmProps: { color: "red" },
          onConfirm: () => { void replaceWorkspace(() => deletePlan(getWorkspace(), active.id)) },
        })}>מחיקת מערכת השעות</Button>
      </Group>
    </Stack>
  )
}

export default PlanSelector
