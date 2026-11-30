<script setup lang="ts">
import { onMounted, ref, watch, nextTick } from 'vue';
import { Check } from '@lucide/vue';
export interface MenuItem { id:string; label?:string; shortcut?:string; disabled?:boolean; checked?:boolean; separator?:boolean }
const props=defineProps<{x:number;y:number;items:MenuItem[];label:string}>();
const emit=defineEmits<{action:[id:string];close:[]}>();
const menu=ref<HTMLElement>(),left=ref(props.x),top=ref(props.y);
let priorFocus:HTMLElement|null=null;
async function position(){await nextTick();if(!menu.value)return;const box=menu.value.getBoundingClientRect();left.value=Math.max(8,Math.min(props.x,window.innerWidth-box.width-8));top.value=Math.max(8,Math.min(props.y,window.innerHeight-box.height-8));}
function buttons(){return [...(menu.value?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')??[])];}
function keydown(event:KeyboardEvent){
 if(event.key===' '||event.key==='Enter'){event.stopPropagation();return;}
 if(event.key==='Escape'||event.key==='Tab'){event.preventDefault();event.stopPropagation();priorFocus?.focus();emit('close');return;}
 const list=buttons(),current=list.indexOf(document.activeElement as HTMLButtonElement);let index=-1;
 if(event.key==='ArrowDown')index=(current+1)%list.length;
 if(event.key==='ArrowUp')index=(current+list.length-1)%list.length;
 if(event.key==='Home')index=0;
 if(event.key==='End')index=list.length-1;
 if(index>=0){event.preventDefault();event.stopPropagation();list[index]?.focus();}
}
watch(()=>[props.x,props.y],position);
onMounted(async()=>{priorFocus=document.activeElement as HTMLElement;await position();buttons()[0]?.focus();});
</script>

<template>
 <div class="action-menu-dismiss" @pointerdown.prevent="emit('close')" @contextmenu.prevent="emit('close')"/>
 <div ref="menu" class="popover action-menu" role="menu" :aria-label="label" :style="{left:`${left}px`,top:`${top}px`}" @keydown="keydown" @contextmenu.prevent>
  <template v-for="item in items" :key="item.id">
   <hr v-if="item.separator" role="separator"/>
   <button v-else :role="item.checked===undefined?'menuitem':'menuitemcheckbox'" :aria-checked="item.checked" :disabled="item.disabled" :data-testid="`action-${item.id}`" @click="emit('action',item.id)">
    <span class="menu-check"><Check v-if="item.checked" :size="13"/></span><span class="menu-label">{{item.label}}</span><kbd v-if="item.shortcut">{{item.shortcut}}</kbd>
   </button>
  </template>
 </div>
</template>
