// Build against SecuGen FDx SDK Pro x64. Binary stdin/stdout only.
#include <windows.h>
#include <sgfplib.h>
#include <io.h>
#include <fcntl.h>
#include <cstdio>
#include <cstring>
struct Session {
 HSGFPM h=nullptr;
 ~Session(){if(h){SGFPM_CloseDevice(h);SGFPM_Terminate(h);}}
};
struct Capture {
 BYTE pixels[4096*4096],probe[400],candidate[400];
 ~Capture(){SecureZeroMemory(this,sizeof(*this));}
};
#include <memory>
int main(int argc,char** argv){
 if(argc!=2)return 1;
 _setmode(_fileno(stdin),_O_BINARY);_setmode(_fileno(stdout),_O_BINARY);
 Session s;
 if(SGFPM_Create(&s.h)||SGFPM_Init(s.h,SG_DEV_AUTO)||SGFPM_OpenDevice(s.h,USB_AUTO_DETECT))return 2;
 if(!strcmp(argv[1],"probe"))return 0;
 auto c=std::make_unique<Capture>();
 DWORD size=0;
 if(SGFPM_SetTemplateFormat(s.h,TEMPLATE_FORMAT_SG400)||SGFPM_GetMaxTemplateSize(s.h,&size)||size!=400)return 3;
 if(SGFPM_GetImageEx(s.h,c->pixels,12000,NULL,60)||SGFPM_CreateTemplate(s.h,NULL,c->pixels,c->probe))return 4;
 SecureZeroMemory(c->pixels,sizeof(c->pixels));
 DWORD found=MAXDWORD;
 for(DWORD i=0;;i++){
 auto n=fread(c->candidate,1,400,stdin);
 if(!n && feof(stdin))break;
 BOOL match=FALSE;
 if(n!=400||SGFPM_MatchTemplate(s.h,c->probe,c->candidate,SL_HIGH,&match))return 5;
 if(match){if(found!=MAXDWORD)return 6;found=i;}
 }
 if(!strcmp(argv[1],"register")){if(found==MAXDWORD)fwrite(c->probe,1,400,stdout);}
 else fwrite(&found,1,4,stdout);
}
