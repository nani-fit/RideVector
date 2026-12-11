// Reuse RideVector's browser session on the dashboard and authorization page.
export function createRideVectorAuthClient(options) {
 const url='https://tmqkxgrybawqoxvykonp.supabase.co';
 const publicKey='sb_publishable_BBHAfO8iGUFa121pWDzu3w_QaEDMI1H';
 return window.supabase.createClient(url,publicKey,options);
}
