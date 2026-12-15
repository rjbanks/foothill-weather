// Foothill Weather adapter. The calculations themselves are the unmodified USFS NFDRS4 library.
// Input: hourly local standard-time weather (not UTC); strict validation in Python.
#include "nfdrs4.h"
#include <iomanip>
#include <sstream>
#include <limits>
int main(int argc, char** argv) {
  if(argc!=5) return 2;
  double latitude=std::stod(argv[1]), annual=std::stod(argv[3]); int slope=std::stoi(argv[4]);
  char fm=argv[2][0];
  if(latitude<-90||latitude>90||annual<=0||annual>200||slope<1||slope>5||std::string("VWXYZ").find(fm)==std::string::npos) return 2;
  NFDRS4 model;
  model.Init(latitude,fm,slope,annual,true,true,true,100,13);
  if(!model.iSetFuelModel(fm)) return 2;
  // Explicit upstream NFDRSInitSample.txt stick parameter values.
  model.SetOneHourParams(.2,.462252733,.35,.4,.06,-1);
  model.SetTenHourParams(.64,.079548303,.35,.4,.06,-1);
  model.SetHundredHourParams(2.,.06,.35,.4,.06,-1);
  model.SetThousandHourParams(3.81,.06,.35,.4,.06,-1);
  std::cout << "time,mc1,mc10,mc100,mc1000,herb,wood,erc,bi,sc,ic\n" << std::setprecision(8);
  std::string line;
  while(std::getline(std::cin,line)){
    std::istringstream ss(line); int y,m,d,h,snow; double t,r,p,s,w; std::string stamp;
    if(!(ss>>stamp>>y>>m>>d>>h>>t>>r>>p>>s>>w>>snow)) return 3;
    model.Update(y,m,d,h,t,r,p,s,w,snow!=0);
    std::cout<<stamp<<","<<model.MC1<<","<<model.MC10<<","<<model.MC100<<","<<model.MC1000<<","<<model.MCHERB<<","<<model.MCWOOD<<","<<model.ERC<<","<<model.BI<<","<<model.SC<<","<<model.IC<<"\n";
  }
}
