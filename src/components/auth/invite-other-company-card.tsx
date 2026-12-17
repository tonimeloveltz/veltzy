import { XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

interface InviteOtherCompanyCardProps {
  companyName: string
  onContinue: () => void
}

// Recusa do accept_invitation (code 'other_company'): a conta ja esta em outra
// empresa e o aceite nao a move. Nada mudou na conta.
const InviteOtherCompanyCard = ({ companyName, onContinue }: InviteOtherCompanyCardProps) => (
  <div className="flex h-dvh items-center justify-center p-4">
    <Card className="w-full max-w-md">
      <CardHeader className="text-center">
        <XCircle className="mx-auto h-12 w-12 text-muted-foreground" />
        <CardTitle className="mt-4">Voce ja pertence a outra empresa</CardTitle>
        <CardDescription>
          Sua conta ja faz parte de outra empresa no Veltzy, por isso o convite
          {companyName ? <> de <strong>{companyName}</strong></> : null} nao pode ser aceito.
          Para entrar nessa equipe, peca a quem te convidou para usar outro email.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex justify-center">
        <Button onClick={onContinue}>Ir para minha conta</Button>
      </CardContent>
    </Card>
  </div>
)

export { InviteOtherCompanyCard }
