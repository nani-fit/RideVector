// Presentation only: the existing auth form remains the only account API caller.
export function createSignupUI({getMode}){
 const $=id=>document.getElementById(id),form=$('auth-form'),email=form.elements.namedItem('email'),password=form.elements.namedItem('password');
 let phase='email',busy=false;
 function render(){
  const signup=getMode()==='signup',confirm=phase==='confirm';
  for(const id of ['signup-email-next','signup-back','signup-edit-email','signup-show-password','auth-submit','auth-toggle','forgot-password'])$(id).disabled=busy;
  email.disabled=busy;password.disabled=busy;
  $('signup-progress').hidden=!signup;$('signup-controls').hidden=!signup;form.hidden=signup&&confirm;
  $('signup-email-next').hidden=!signup||phase!=='email';$('signup-back').hidden=!signup||phase!=='password';$('signup-edit-email').hidden=!signup||!confirm;
  $('signup-show-password').hidden=!signup||phase!=='password';$('signup-password-hint').hidden=!signup||phase!=='password';$('signup-legal').hidden=!signup;
  if(!signup)return;
  const index={email:1,password:2,confirm:3}[phase];$('signup-progress').setAttribute('aria-valuenow',String(index));$('signup-progress').setAttribute('aria-valuetext',['Enter your email','Choose your password','Confirm your email'][index-1]);
  for(const node of $('signup-progress').querySelectorAll('[data-signup-stage]')){const current=Number(node.dataset.signupStage);node.classList.toggle('complete',current<index);node.setAttribute('aria-current',current===index?'step':'false');}
  email.closest('label').hidden=phase!=='email';email.required=phase==='email';
  // Email is still included in FormData when its completed step is hidden.
  password.closest('label').hidden=phase!=='password';password.disabled=busy||phase!=='password';password.required=phase==='password';
  $('auth-submit').hidden=phase!=='password';$('signup-email-summary').hidden=phase!=='password';$('signup-email-summary').textContent=phase==='password'?'Creating an account for '+email.value.trim():'';
  $('signup-password-hint').textContent=password.value.length>=8?'✓ At least 8 characters.':'Use at least 8 characters.';
 }
 function next(){if(getMode()!=='signup'||phase!=='email'||!email.reportValidity())return;phase='password';render();password.focus();}
 $('signup-email-next').onclick=next;
 $('signup-back').onclick=()=>{phase='email';password.type='password';$('signup-show-password').setAttribute('aria-pressed','false');$('signup-show-password').textContent='Show password';render();email.focus();};
 $('signup-edit-email').onclick=()=>{phase='email';$('auth-message').textContent='';render();email.focus();};
 $('signup-show-password').onclick=()=>{const show=password.type==='password';password.type=show?'text':'password';$('signup-show-password').setAttribute('aria-pressed',String(show));$('signup-show-password').textContent=show?'Hide password':'Show password';};
 password.addEventListener('input',()=>{if(getMode()==='signup')$('signup-password-hint').textContent=password.value.length>=8?'✓ At least 8 characters.':'Use at least 8 characters.';});
 form.addEventListener('submit',event=>{if(getMode()==='signup'&&phase!=='password'){event.preventDefault();event.stopImmediatePropagation();next();}},true);
 return {
  setMode(){phase='email';password.disabled=false;password.type='password';$('auth-submit').hidden=false;$('signup-email-summary').hidden=true;$('signup-show-password').textContent='Show password';$('signup-show-password').setAttribute('aria-pressed','false');render();},
  setBusy(value){busy=value;render();},
  confirmEmail(){phase='confirm';password.value='';render();$('auth-message').focus();}
 };
}
