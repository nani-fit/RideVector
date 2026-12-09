// Existing provider callbacks require an authorization cookie on ridevector.app.
export function openProviderSetup(){
  if(location.hostname!=='train.nanisummit.app')return false;
  location.assign('https://ridevector.app/#connections');
  return true;
}
