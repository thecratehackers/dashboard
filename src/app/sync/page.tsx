import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import SyncHistoryClient from './SyncHistoryClient';

export default async function SyncPage() {
  const session = await auth();

  if (!session?.user) {
    redirect('/login');
  }

  return <SyncHistoryClient />;
}




