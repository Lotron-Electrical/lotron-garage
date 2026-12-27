import subprocess
s='''set -e
mkdir -p /content/b && tar xzf /content/b.tgz -C /content/b
(apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq libxi6 libxrender1 libgl1 libsm6 libxkbcommon0 libxxf86vm1 libxfixes3 libegl1 xz-utils) >/dev/null 2>&1 &
cd /content; test -d blender || (wget -q https://download.blender.org/release/Blender4.1/blender-4.1.1-linux-x64.tar.xz -O bl.tar.xz && mkdir blender && tar xf bl.tar.xz -C blender --strip-components 1)
wait; blender/blender --version | head -1; nvidia-smi --query-gpu=name,driver_version --format=csv,noheader; nproc'''
p=subprocess.run(['bash','-c',s],capture_output=True,text=True); print(p.stdout[-800:],p.stderr[-800:],p.returncode)
