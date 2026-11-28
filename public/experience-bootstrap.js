// Default to the current interface. A preview URL or explicit choice opts in.
(()=>{let mode='classic';try{const requested=new URL(location.href).searchParams.get('experience');mode=['classic','refreshed'].includes(requested)?requested:localStorage.getItem('ridevector-experience')||'classic';}catch{}document.documentElement.dataset.experience=mode==='refreshed'?'refreshed':'classic';})();
