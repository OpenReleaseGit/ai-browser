// Renders the background art: folded ribbons of liquid glass. tide W H OUT.ppm scene
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <thread>
#include <vector>
#include <algorithm>
struct V{float x,y,z;};
V operator+(V a,V b){return{a.x+b.x,a.y+b.y,a.z+b.z};}V operator-(V a,V b){return{a.x-b.x,a.y-b.y,a.z-b.z};}
V operator*(V a,float s){return{a.x*s,a.y*s,a.z*s};}V operator*(V a,V b){return{a.x*b.x,a.y*b.y,a.z*b.z};}
float dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;}float len(V a){return sqrtf(dot(a,a));}V norm(V a){return a*(1/len(a));}
V mix(V a,V b,float t){return a*(1-t)+b*t;}float cl(float x,float a=0,float b=1){return std::min(std::max(x,a),b);}
float ss(float a,float b,float x){x=cl((x-a)/(b-a));return x*x*(3-2*x);}
float smin(float a,float b,float k){float h=std::max(k-fabsf(a-b),0.f)/k;return std::min(a,b)-h*h*k*.25f;}
void rot(float&a,float&b,float t){float c=cosf(t),s=sinf(t),x=a*c-b*s;b=a*s+b*c;a=x;}
int scene=0;
// A ribbon bent into a ring: twisted, flattened and grooved like pulled glass.
float ribbon(V p,float R,float r,float flat,float tw,float folds,float depth,float ph){
  float u=atan2f(p.z,p.x),a=sqrtf(p.x*p.x+p.z*p.z)-R,b=p.y;
  float w=r*(1+.35f*sinf(u*2+ph)+.18f*sinf(u*3-ph*2));
  rot(a,b,u*tw+ph+.5f*sinf(u*2+ph));
  float v=atan2f(b/flat,a),q=sqrtf(a*a+b*b/(flat*flat));
  float g=sinf(v*folds+u*3+sinf(u*2+ph)*1.6f);
  float h=sinf(v*folds*2.6f-u*5+ph);
  return (q-w*(1+depth*g+depth*.28f*h))*flat*.62f;
}
float map(V p){
  float d;
  if(scene==0){
    V a=p-V{2.5f,.55f,0};rot(a.y,a.z,1.05f);rot(a.x,a.y,.45f);
    d=ribbon(a,1.75f,.62f,.42f,1.5f,7,.09f,.6f);
    V b=p-V{1.7f,-1.9f,.9f};rot(b.y,b.z,.55f);rot(b.x,b.y,-.38f);
    d=smin(d,ribbon(b,3.1f,.52f,.38f,1,7,.10f,2.2f),.45f);
    V c=p-V{4.1f,1.9f,-1.2f};rot(c.y,c.z,1.5f);rot(c.x,c.z,.5f);
    d=smin(d,ribbon(c,2.3f,.5f,.5f,2,4,.12f,4.1f),.4f);
  }else if(scene==1){
    V a=p-V{2.1f,-1.7f,.3f};rot(a.y,a.z,.42f);rot(a.x,a.y,.42f);
    d=ribbon(a,3.f,.62f,.34f,1.5f,7,.10f,3.4f);
    V b=p-V{3.f,1.2f,-.5f};rot(b.y,b.z,1.25f);rot(b.x,b.y,-.6f);
    d=smin(d,ribbon(b,1.9f,.66f,.36f,1,6,.10f,1.3f),.5f);
    V c=p-V{4.6f,.2f,-1.6f};rot(c.y,c.z,1.0f);rot(c.x,c.y,1.2f);
    d=smin(d,ribbon(c,2.6f,.5f,.4f,2,5,.12f,5.f),.4f);
  }else{
    V a=p-V{2.7f,.2f,0};rot(a.y,a.z,1.4f);rot(a.x,a.z,-.5f);
    d=ribbon(a,1.95f,.85f,.24f,.5f,6,.1f,.2f);
    V b=p-V{2.9f,.3f,.2f};rot(b.y,b.z,.6f);rot(b.x,b.y,1.1f);
    d=smin(d,ribbon(b,1.2f,.5f,.32f,1,5,.13f,3.f),.35f);
    V c=p-V{2.2f,-2.4f,1.f};rot(c.y,c.z,.35f);
    d=smin(d,ribbon(c,3.6f,.45f,.4f,1,5,.14f,1.2f),.4f);
  }
  static const float D[9][4]={{.55f,2.05f,.5f,.09f},{.2f,2.35f,-.2f,.045f},{.95f,2.45f,.4f,.05f},{.15f,-.55f,1.2f,.07f},{-.15f,-.25f,.6f,.035f},{.42f,1.35f,1.f,.04f},{-.5f,-.95f,1.4f,.03f},{1.4f,2.75f,0,.035f},{.35f,.1f,.4f,.05f}};
  for(auto&s:D){V q=p-V{s[0],s[1],s[2]};d=smin(d,len(q)-s[3],.12f);}
  return d;
}
V nrm(V p){float e=.0012f,c=map(p);return norm(V{map(p+V{e,0,0})-c,map(p+V{0,e,0})-c,map(p+V{0,0,e})-c});}
V moonC,lampC,deepC,hazeC;
V env(V d){
  float up=d.y*.5f+.5f;
  V c=mix(deepC*.25f,deepC*1.1f,up*up);
  float az=atan2f(d.x,-d.z);
  // Long soft panels: these are the streaks in the glass.
  float a=ss(.93f,.995f,sinf(az*1.f+d.y*1.6f+.5f))*ss(-.35f,.5f,d.y)*(.55f+.45f*sinf(d.y*9+az*3));
  float b=ss(.965f,.995f,sinf(az*2.f-d.y*3.1f+2.2f));
  float k=ss(.93f,.985f,dot(d,norm(V{-.45f,-.38f,-.8f})));
  float k2=ss(.93f,.99f,dot(d,norm(V{.85f,-.1f,.45f})));
  return c+moonC*(2.5f*a+.9f*b)+lampC*(2.6f*k+1.7f*k2);
}
V back(float x,float y){
  float n=.5f+.25f*sinf(x*1.3f+y*2.1f+sinf(y*1.7f+x))+.25f*sinf(x*2.3f-y*1.2f+2*sinf(x*.9f));
  float g=expf(-((x+.55f)*(x+.55f)*.55f+(y-.35f)*(y-.35f)*1.1f));
  V c=mix(deepC*.30f,hazeC*.62f,g*.44f+.12f*n);
  float l=expf(-((x-1.3f)*(x-1.3f)*.8f+(y+.95f)*(y+.95f)*2.6f));
  return c+lampC*(.16f*l);
}
bool march(V o,V d,float&t,int n){for(int i=0;i<n;i++){float h=map(o+d*t);if(h<.0009f*t)return true;t+=h;if(t>16)return false;}return false;}
V shade(V o,V d,int depth,float bx,float by){
  float t=depth?.03f:3.2f;
  if(!march(o,d,t,depth?70:190))return depth?env(d):back(bx,by);
  V p=o+d*t,n=nrm(p);
  float f=.13f+.87f*powf(1-cl(-dot(n,d)),4.2f);
  V r=d-n*(2*dot(d,n));
  V refl=depth<2?shade(p+n*.004f,r,depth+1,0,0):env(r);
  // Dark glass: a little of what lies behind shows through, bent.
  V in=norm(d*.72f-n*.38f);
  V thru=env(in)*V{.10f,.13f,.14f}+deepC*.12f;
  float ao=cl(map(p+n*.22f)/.22f*1.3f+.25f);
  V c=(refl*f*2.1f+thru)*(.35f+.65f*ao);
  return mix(c,hazeC*.25f,ss(7,15,t)*.75f*(depth==0));
}
int main(int c,char**v){
  int W=atoi(v[1]),H=atoi(v[2]);scene=atoi(v[4]);int A=c>5?atoi(v[5]):2;
  V pal[3][4]={{{.80f,.97f,1.f},{1.f,.55f,.25f},{.035f,.075f,.10f},{.11f,.21f,.25f}},
               {{1.f,.86f,.74f},{1.f,.36f,.26f},{.06f,.035f,.055f},{.30f,.14f,.13f}},
               {{.86f,.93f,1.f},{.45f,.95f,.75f},{.045f,.055f,.075f},{.20f,.23f,.27f}}};
  moonC=pal[scene][0];lampC=pal[scene][1];deepC=pal[scene][2];hazeC=pal[scene][3];
  std::vector<unsigned char> im(W*H*3);std::vector<std::thread> T;int N=std::thread::hardware_concurrency();
  for(int k=0;k<N;k++)T.emplace_back([&,k]{for(int y=k;y<H;y+=N)for(int x=0;x<W;x++){V s{0,0,0};
    for(int i=0;i<A*A;i++){float px=(x+(i%A+.5f)/A)/W*2-1,py=1-(y+(i/A+.5f)/A)/H*2;float as=float(W)/H;px*=as;
      V d=norm(V{px*.5f,py*.5f,-1.f});V o{.6f,0,6.6f};V q=shade(o,d,0,px,py);
      float m=std::max(q.x,std::max(q.y,q.z));if(m>1)q=q*(1/m)+V{1,1,1}*cl((m-1)*.35f);s=s+q;}
    s=s*(1.f/(A*A));float ns=((rand()&255)/255.f-.5f)*.008f;
    float ch[3]={s.x,s.y,s.z};for(int j=0;j<3;j++)im[(y*W+x)*3+j]=(unsigned char)(255*cl(powf(cl(ch[j]*1.15f/(1+ch[j]*.15f)),1/2.2f)+ns));}});
  for(auto&t:T)t.join();FILE*f=fopen(v[3],"wb");fprintf(f,"P6\n%d %d\n255\n",W,H);fwrite(im.data(),1,im.size(),f);fclose(f);}
