import { signOut } from '@/app/actions';
export default function SignOut() {
  return <form action={signOut}><button className="linkish" type="submit">Se déconnecter</button></form>;
}
