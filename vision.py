"""Rank up to 18 frames with local CLIP. No network requests."""
import sys,os,json,subprocess,base64,math
import numpy as np
import onnxruntime as rt
from tokenizers import Tokenizer
os.environ['TOKENIZERS_PARALLELISM']='false'
opt=rt.SessionOptions()
opt.intra_op_num_threads=2
opt.inter_op_num_threads=1
def net(kind):
    return rt.InferenceSession('models/'+kind+'_model_quantized.onnx',opt,providers=['CPUExecutionProvider'])
def unit(x):
    return x/np.maximum(np.linalg.norm(x,axis=-1,keepdims=True),1e-8)
def run(path,duration,query):
    tokenizer=Tokenizer.from_file('models/tokenizer.json')
    tokenizer.enable_truncation(max_length=77)
    text=net('text')
    labels=['a person speaking to the camera','a screen recording of software','a close up of food or a drink','a title card with words','an outdoor landscape','an illustration or animation','a product on display']
    prompts=[query,'a photo of '+query,'an illustration of '+query]+labels if query else labels
    vec=unit(np.stack([text.run(None,{'input_ids':np.array([tokenizer.encode(x).ids],dtype=np.int64)})[0][0] for x in prompts]))
    del text
    vision=net('vision')
    n=min(18,max(1,math.ceil(duration)))
    step=duration/n
    base=['ffmpeg','-nostdin','-loglevel','error','-threads','2','-filter_threads','1']
    raw=subprocess.check_output(base+['-protocol_whitelist','file','-format_whitelist','mov,matroska,webm','-i',path,'-vf',f'fps={n/duration:.8f},scale=224:224:force_original_aspect_ratio=increase,crop=224:224,setsar=1','-frames:v',str(n),'-pix_fmt','rgb24','-f','rawvideo','-'],timeout=70)
    frames=np.frombuffer(raw,dtype=np.uint8).reshape(-1,224,224,3)
    if not len(frames):raise ValueError('empty')
    pixels=(frames/255.-[.48145466,.4578275,.40821073])/[.26862954,.26130258,.27577711]
    pixels=pixels.transpose(0,3,1,2).astype('float32')
    embeds=unit(np.concatenate([vision.run(None,{'pixel_values':pixels[i:i+2]})[0] for i in range(0,len(frames),2)]))
    scores=embeds@vec.T
    groups=[[0]]
    for i in range(1,len(frames)):
        if embeds[groups[-1][0]]@embeds[i]<.86:groups.append([])
        groups[-1].append(i)
    if query:
        # Rank scenes against generic visual descriptions, avoiding repeated neighbouring frames.
        relevance=scores[:,:3].mean(axis=1)-scores[:,3:].mean(axis=1)
        groups.sort(key=lambda g:float(relevance[g].mean()),reverse=True)
        chosen=[max(g,key=lambda i:relevance[i]) for g in groups[:4]]
    else:
        chosen=[g[0] for g in groups]
        if len(chosen)>6:chosen=[chosen[i] for i in np.linspace(0,len(chosen)-1,6,dtype=int)]
    items=[]
    for i in chosen:
        jpeg=subprocess.check_output(base+['-f','rawvideo','-pix_fmt','rgb24','-s','224x224','-i','pipe:0','-frames:v','1','-f','mjpeg','pipe:1'],input=frames[i].tobytes(),timeout=8)
        items.append(dict(time=round((i+.5)*step,2),label='Match '+str(len(items)+1) if query else labels[int(scores[i].argmax())],image=base64.b64encode(jpeg).decode()))
    return dict(items=items,count=len(frames),step=round(step,2))
if __name__=='__main__':
    print(json.dumps(run(sys.argv[1],float(sys.argv[2]),sys.argv[3])))
