export type Tipo='parede'|'guarda'|'estante'|'sacaria'|'pecas'|'escada'|'caixas'|'pallet'
export type Material='cimento'|'argamassa'|'conexoes'|'outro'
// Objetos de chão que podem receber produtos
export const noChao=(o:Obj)=>o.tipo==='sacaria'||o.tipo==='caixas'||o.tipo==='pallet'
export type Obj={id:string;tipo:Tipo;nome:string;x:number;z:number;rot:number;l:number;a:number;p:number;niveis:number;divisoes?:number;sacos?:number;material?:Material;amarrado?:boolean;pallet?:boolean}
// Divisões lado a lado de uma estante: valor informado ou calculado pela largura
export const colunas=(o:Obj)=>o.divisoes??Math.max(1,Math.round(o.l/.8))
export type Projeto={piso:{l:number;c:number;parede:number;cumeeira:number};objetos:Obj[]}
export const novo=(tipo:Tipo,nome:string,x:number,z:number,l:number,a:number,p:number,rot=0,niveis=4):Obj=>({id:crypto.randomUUID(),tipo,nome,x,z,l,a,p,rot,niveis})
// Layout inicial aproximado em metros. Posições de objetos são provisórias e editáveis.
export const inicial=():Projeto=>({piso:{l:14,c:16,parede:2.2,cumeeira:4},objetos:[
 // Prateleira secundária, mantida na posição já aprovada.
 novo('estante','Prateleira (5 espaços)',0,-5.1,7,2,.9,0,5),
 // Caixas somente na parede lateral próxima à câmera.
 // Rotacionadas mais 90 graus em relação à versão anterior; sem caixas na quina.
 novo('caixas','Mercadorias em caixas - parede lateral próxima à câmera',-6.55,0,.9,1.25,13.2,Math.PI),
 // Sem sacarias nesta quina/parede; serão posicionadas depois conforme a disposição real.

 // Uma única escada no canto inferior esquerdo, preservada.
 novo('escada','Escada inferior esquerda',-5.4,3.95,2.2,1.2,2.4)
]})
// Chave v2 força carregar o novo layout, sem reutilizar o layout antigo salvo.
const K='almox-v8'
export function carregar():Projeto{try{const s=localStorage.getItem(K);if(s)return JSON.parse(s)}catch{}return inicial()}
export function salvar(p:Projeto){try{localStorage.setItem(K,JSON.stringify(p));return true}catch{return false}}
