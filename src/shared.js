export const stage = document.getElementById('stage');
export const element = id => stage.querySelector('#' + id) ?? document.getElementById(id);
export const notes = [
  { value: 5, ink: '#c4c6c2', paper: '#b8bab6', seconds: 28 },
  { value: 10, ink: '#f5a296', paper: '#d48778', seconds: 34 },
  { value: 20, ink: '#9dc7f8', paper: '#82afd6', seconds: 41 },
  { value: 50, ink: '#ffc791', paper: '#e3ad71', seconds: 49 },
  { value: 100, ink: '#b9db9a', paper: '#9fbd73', seconds: 60 },
  { value: 200, ink: '#fae195', paper: '#dbc385', seconds: 70 },
  { value: 500, ink: '#e2b9ec', paper: '#b28ebd', seconds: 80 }
];
const money = new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR', minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const euros = value => money.format(value);
export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const random = (min, max) => min + Math.random() * (max - min);
const weights = [27, 24, 21, 17, 7, 3, 1];
export function chooseNote() {
  let draw = Math.random() * 100;
  return notes.find((_, index) => (draw -= weights[index]) < 0);
}
