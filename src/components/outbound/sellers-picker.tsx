import { Checkbox } from '@/components/ui/checkbox'
import { useTeamMembers } from '@/hooks/use-team'

interface SellersPickerProps {
  value: string[]
  onChange: (ids: string[]) => void
}

/** Multi-seleção de vendedores (profiles.id) da empresa. */
export const SellersPicker = ({ value, onChange }: SellersPickerProps) => {
  const { data: members } = useTeamMembers()
  const toggle = (id: string, checked: boolean) =>
    onChange(checked ? [...value, id] : value.filter((v) => v !== id))

  if (!members?.length) return <p className="text-sm text-muted-foreground">Nenhum membro na equipe.</p>

  return (
    <div className="grid max-h-40 gap-2 overflow-y-auto rounded-md border p-3 sm:grid-cols-2">
      {members.map((m) => (
        <label key={m.id} className="flex cursor-pointer items-center gap-2 text-sm">
          <Checkbox checked={value.includes(m.id)} onCheckedChange={(c) => toggle(m.id, c === true)} />
          <span className="truncate">{m.name}</span>
        </label>
      ))}
    </div>
  )
}
