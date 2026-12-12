import { useLocalSearchParams } from 'expo-router'
import { ApplicationDetail } from '../../screens/Applications'

export default function Page() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <ApplicationDetail id={id} />
}
