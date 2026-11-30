<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue';

const props=defineProps<{value?:string|number|null}>();
const emit=defineEmits<{change:[event:Event]}>();
const input=ref<HTMLInputElement>();
let pending=false;

function accepted(){return String(props.value??'');}
function synchronize(){
 const element=input.value;
 if(element&&element.value!==accepted())element.value=accepted();
}
function reconcile(){void nextTick(()=>{if(!pending)synchronize();});}
function changed(event:Event){
 const element=event.target as HTMLInputElement;
 pending=false;
 // A partial minus/decimal or an empty number must not become a model zero.
 // Range/clamping rules still belong to the existing command handler.
 if(element.type==='number'&&!Number.isFinite(element.valueAsNumber)){reconcile();return;}
 if(element.value!==accepted())emit('change',event);
 // The handler may normalize, clamp or reject the submitted value.
 reconcile();
}
function blurred(){pending=false;reconcile();}
function keydown(event:KeyboardEvent){
 if(event.isComposing)return;
 if((event.ctrlKey||event.metaKey)&&['s','o'].includes(event.key.toLowerCase())){
  // Commit before the application handles Save/Open. Preserve the key event
  // so the existing global shortcut remains the sole command authority.
  input.value?.blur();
 }else if(event.key==='Escape'){
  event.preventDefault();event.stopPropagation();pending=false;synchronize();
 }else if(event.key==='Enter'){
  event.preventDefault();input.value?.blur();
 }
}
watch(()=>props.value,()=>{if(!pending)synchronize();},{flush:'post'});
onMounted(synchronize);
</script>

<template>
 <!-- Keep uncommitted text in the native control, including partial numbers and
      its undo buffer. A Vue :value binding would overwrite it on status updates. -->
 <input ref="input" @input="pending=true" @change="changed" @blur="blurred" @keydown="keydown"/>
</template>
