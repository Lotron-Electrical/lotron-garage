import numpy as np, wave, sys
w=wave.open(sys.argv[1]); sr=w.getframerate(); x=np.frombuffer(w.readframes(w.getnframes()),dtype=np.int16).astype(float)/32768
hop=256; n=2048; win=np.hanning(n)
fr=[np.abs(np.fft.rfft(x[i:i+n]*win)) for i in range(0,len(x)-n,hop)]
S=np.array(fr); f=np.fft.rfftfreq(n,1/sr)
flux=np.maximum(np.diff(np.log1p(S*50),axis=0),0).sum(1)
for i in np.argsort(flux)[::-1][:14]: print(round((i+1)*hop/sr+n/2/sr,3), round(flux[i],1))
# dominant pitch 150-1000 Hz per 50ms
band=(f>180)&(f<1000)
for i in range(0,len(S),4):
    k=np.argmax(S[i][band]); fq=f[band][k]; midi=69+12*np.log2(fq/440)
    print("t=%.2f %.0fHz midi%.1f e%.1f"%(i*hop/sr+n/2/sr,fq,midi,S[i][band].max()))
