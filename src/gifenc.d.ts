declare module 'gifenc/dist/gifenc.esm.js' {
  export function quantize(pixels:Uint8ClampedArray,colors:number):number[][]
  export function applyPalette(pixels:Uint8ClampedArray,palette:number[][]):Uint8Array
  export function GIFEncoder(options:{auto:boolean}):{
    writeHeader():void
    writeFrame(indices:Uint8Array,width:number,height:number,options:{
      first:boolean,palette:number[][],delay:number,repeat:number
    }):void
    bytesView():Uint8Array<ArrayBuffer>
    finish():void
    reset():void
  }
}
